/**
 * ==============================================================================
 * VYNTRA MEDIA ASSET SERVICE (Phase 6)
 * Centralized repository management, ownership verification, and reference safety
 * ==============================================================================
 */

import { prisma } from '@/lib/prisma';
import { getStorageProvider } from '@/lib/storage';
import { MediaAssetCategory } from '@prisma/client';

export interface MediaAssetItem {
  id: string;
  vendorId: string | null;
  title: string;
  fileName: string;
  fileSize: number;
  mimeType: string;
  width: number | null;
  height: number | null;
  url: string;
  thumbnailUrl: string | null;
  category: MediaAssetCategory;
  tags: string[];
  referenceCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface ListMediaOptions {
  vendorId?: string | null;
  isAdmin?: boolean;
  category?: string;
  query?: string;
  page?: number;
  limit?: number;
}

/**
 * Lists media assets respecting vendor ownership boundaries and filters
 */
export async function listMediaAssets(options: ListMediaOptions): Promise<{
  items: MediaAssetItem[];
  total: number;
  page: number;
  totalPages: number;
}> {
  const page = Math.max(1, options.page || 1);
  const limit = Math.min(50, Math.max(1, options.limit || 20));
  const skip = (page - 1) * limit;

  {
    const where: any = {};
    if (!options.isAdmin) {
      // Vendors can strictly see only their own assets (or shared platform assets where vendorId is null)
      where.OR = [
        { vendorId: options.vendorId || 'unmatched-guest' },
        { vendorId: null },
      ];
    } else if (options.vendorId) {
      where.vendorId = options.vendorId;
    }

    if (options.category && options.category !== 'ALL' && Object.values(MediaAssetCategory).includes(options.category as any)) {
      where.category = options.category as MediaAssetCategory;
    }

    if (options.query && options.query.trim()) {
      const q = options.query.trim();
      where.AND = [
        {
          OR: [
            { title: { contains: q, mode: 'insensitive' } },
            { fileName: { contains: q, mode: 'insensitive' } },
            { tags: { has: q.toLowerCase() } },
          ],
        },
      ];
    }

    const [records, total] = await Promise.all([
      prisma.mediaAsset.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip,
        take: limit,
      }),
      prisma.mediaAsset.count({ where }),
    ]);

    const items: MediaAssetItem[] = records.map((r) => ({
      id: r.id,
      vendorId: r.vendorId,
      title: r.title,
      fileName: r.fileName,
      fileSize: r.fileSize,
      mimeType: r.mimeType,
      width: r.width,
      height: r.height,
      url: r.url,
      thumbnailUrl: r.thumbnailUrl || r.url,
      category: r.category,
      tags: r.tags,
      referenceCount: r.referenceCount,
      createdAt: r.createdAt.toISOString(),
      updatedAt: r.updatedAt.toISOString(),
    }));

    return {
      items,
      total,
      page,
      totalPages: Math.ceil(total / limit) || 1,
    };
  }
}

/**
 * Creates a new media asset record with ownership assignment
 */
export async function createMediaAssetRecord(data: {
  vendorId?: string | null;
  title: string;
  fileName: string;
  fileSize: number;
  mimeType: string;
  width?: number | null;
  height?: number | null;
  url: string;
  thumbnailUrl?: string | null;
  category: MediaAssetCategory;
  tags?: string[];
}): Promise<MediaAssetItem> {
  const cleanTags = (data.tags || []).map((t) => t.trim().toLowerCase()).filter(Boolean);

  {
    const record = await prisma.mediaAsset.create({
      data: {
        vendorId: data.vendorId || null,
        title: data.title,
        fileName: data.fileName,
        fileSize: data.fileSize,
        mimeType: data.mimeType,
        width: data.width || null,
        height: data.height || null,
        url: data.url,
        thumbnailUrl: data.thumbnailUrl || data.url,
        category: data.category,
        tags: cleanTags,
        referenceCount: 0,
      },
    });

    return {
      id: record.id,
      vendorId: record.vendorId,
      title: record.title,
      fileName: record.fileName,
      fileSize: record.fileSize,
      mimeType: record.mimeType,
      width: record.width,
      height: record.height,
      url: record.url,
      thumbnailUrl: record.thumbnailUrl,
      category: record.category,
      tags: record.tags,
      referenceCount: record.referenceCount,
      createdAt: record.createdAt.toISOString(),
      updatedAt: record.updatedAt.toISOString(),
    };
  }
}

/**
 * Checks if an asset is referenced by products, swatches, or A+ content
 */
export async function checkAssetReferences(assetIdOrUrl: string): Promise<number> {
  const [imagesWithUrl, variantsWithUrl] = await Promise.all([
    prisma.productImage.count({ where: { url: assetIdOrUrl } }),
    prisma.productVariant.count({ where: { imageUrl: assetIdOrUrl } }),
  ]);
  return imagesWithUrl + variantsWithUrl;
}

/**
 * Deletes a media asset with strict ownership and reference safeguards
 */
export async function deleteMediaAsset(
  assetId: string,
  requester: { vendorProfileId?: string | null; isAdmin?: boolean; force?: boolean }
): Promise<{
  success: boolean;
  message: string;
  referenced?: boolean;
  referenceCount?: number;
}> {
  let asset: MediaAssetItem | null = null;

  {
    const record = await prisma.mediaAsset.findUnique({ where: { id: assetId } });
    if (record) {
      asset = {
        id: record.id,
        vendorId: record.vendorId,
        title: record.title,
        fileName: record.fileName,
        fileSize: record.fileSize,
        mimeType: record.mimeType,
        width: record.width,
        height: record.height,
        url: record.url,
        thumbnailUrl: record.thumbnailUrl,
        category: record.category,
        tags: record.tags,
        referenceCount: record.referenceCount,
        createdAt: record.createdAt.toISOString(),
        updatedAt: record.updatedAt.toISOString(),
      };
    }
  }

  if (!asset) {
    return { success: false, message: 'Media asset not found.' };
  }

  // 1. Strict Ownership Check
  if (!requester.isAdmin) {
    if (!asset.vendorId || asset.vendorId !== requester.vendorProfileId) {
      return {
        success: false,
        message: 'Access Denied: You can only delete media assets owned by your vendor account.',
      };
    }
  }

  // 2. Reference Protection Check
  const liveReferences = await checkAssetReferences(asset.url);
  const totalReferences = Math.max(asset.referenceCount, liveReferences);

  if (totalReferences > 0 && !requester.force) {
    return {
      success: false,
      referenced: true,
      referenceCount: totalReferences,
      message: `Asset is currently referenced by ${totalReferences} active product(s) or swatch(es). Safe deletion requires confirmation to avoid broken images.`,
    };
  }

  // 3. Remove the record first, so a failed delete never leaves a record pointing at a missing file
  await prisma.mediaAsset.delete({ where: { id: assetId } });

  // 4. Then the file itself (a leftover file is harmless)
  await getStorageProvider().delete(asset.url);

  return { success: true, message: 'Media asset permanently deleted.' };
}
