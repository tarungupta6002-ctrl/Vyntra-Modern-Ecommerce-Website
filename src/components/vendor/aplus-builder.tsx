'use client';

import React, { useState } from 'react';
import {
  Sparkles,
  GalleryHorizontal,
  Plus,
  Trash2,
  ChevronUp,
  ChevronDown,
  Layout,
  Image as ImageIcon,
  Type,
  Eye,
  Sliders,
  CheckCircle2,
  Layers,
  Store,
  Grid,
  Columns,
  BookOpen,
  FolderOpen,
} from 'lucide-react';
import { APlusData, APlusModule, APlusModuleType, APlusHeaderStyle, APlusFeatureCard } from '@/types/aplus';
import { MediaPickerModal, SelectedMedia } from '@/components/media/media-picker-modal';

import { useEscapeKey } from '@/hooks/use-escape-key';
interface APlusBuilderProps {
  aplusData: APlusData;
  onChange: (data: APlusData) => void;
  brandName?: string;
}

const MODULE_DEFINITIONS: Array<{
  type: APlusModuleType;
  title: string;
  desc: string;
  icon: React.ElementType;
}> = [
  {
    type: 'hero_banner',
    title: 'Full-width banner',
    desc: 'One wide photo across the page (for example 970 × 600).',
    icon: Layout,
  },
  {
    type: 'image_text_split',
    title: 'Photo with text',
    desc: 'A photo beside a short paragraph.',
    icon: Columns,
  },
  {
    type: 'feature_cards_3',
    title: 'Three feature cards',
    desc: 'Three cards, each with a photo, title and line of text.',
    icon: Grid,
  },
  {
    type: 'feature_cards_4',
    title: 'Four feature cards',
    desc: 'Four smaller cards for key features.',
    icon: Grid,
  },
  {
    type: 'lifestyle_gallery',
    title: 'Photo gallery',
    desc: 'Three photos of the product in use.',
    icon: ImageIcon,
  },
  {
    type: 'craftsmanship_story',
    title: 'Materials and making',
    desc: 'Text with a few short facts',
    icon: Sparkles,
  },
  {
    type: 'product_highlights',
    title: 'Highlights grid',
    desc: 'A grid of short points about the product.',
    icon: CheckCircle2,
  },
  {
    type: 'care_and_size',
    title: 'Care instructions',
    desc: 'How to wash and look after the product.',
    icon: Sliders,
  },
  {
    type: 'brand_story',
    title: 'Brand story',
    desc: 'Who you are, where you work and since when, with a photo and an optional quote.',
    icon: BookOpen,
  },
  {
    type: 'feature_carousel',
    title: 'Feature carousel',
    desc: 'Tabs across the top; each tab shows a large photo with a heading and short text (2 to 6 features).',
    icon: GalleryHorizontal,
  },
  {
    type: 'promo_banner',
    title: 'Brand banner',
    desc: 'A wide graphic for your brand or collection.',
    icon: Layers,
  },
];

export function APlusBuilder({ aplusData, onChange, brandName = 'Official Brand' }: APlusBuilderProps) {
  const [showAddMenu, setShowAddMenu] = useState(false);
  useEscapeKey(Boolean(showAddMenu), () => setShowAddMenu(false));
  const [highlightedModuleId, setHighlightedModuleId] = useState<string | null>(null);

  // Central Media Manager Integration (Phase 6)
  const [isMediaModalOpen, setIsMediaModalOpen] = useState(false);
  const [mediaModuleIdx, setMediaModuleIdx] = useState<number | null>(null);
  const [mediaFieldKey, setMediaFieldKey] = useState<string>('imageUrl');

  const openPickerForModule = (idx: number, field: string = 'imageUrl') => {
    setMediaModuleIdx(idx);
    setMediaFieldKey(field);
    setIsMediaModalOpen(true);
  };

  const handleSelectModuleMedia = (asset: SelectedMedia) => {
    if (mediaModuleIdx === null) return;
    if (mediaFieldKey.startsWith('card:')) {
      handleUpdateCard(mediaModuleIdx, Number(mediaFieldKey.slice(5)), { imageUrl: asset.url });
      return;
    }
    handleUpdateModule(mediaModuleIdx, { [mediaFieldKey]: asset.url });
  };

  /** Edits one card of a "feature cards" section, keeping exactly 3 or 4 cards. */
  const handleUpdateCard = (modIdx: number, cardIdx: number, patch: Partial<APlusFeatureCard>) => {
    const mod = aplusData.modules[modIdx];
    if (!mod) return;
    const count = mod.type === 'feature_carousel' ? Math.max((mod.cards || []).length, cardIdx + 1) : mod.type === 'feature_cards_4' ? 4 : 3;
    const cards: APlusFeatureCard[] = Array.from({ length: count }, (_, i) => {
      const c = (mod.cards || [])[i];
      return c ? { ...c } : { id: `card-${Date.now()}-${i}`, title: '', description: '', imageUrl: '' };
    });
    cards[cardIdx] = { ...cards[cardIdx], ...patch };
    handleUpdateModule(modIdx, { cards });
  };

  // Update header configuration
  const handleUpdateHeader = (field: keyof APlusData, value: any) => {
    onChange({
      ...aplusData,
      [field]: value,
    });
  };

  // Add new module
  const handleAddModule = (type: APlusModuleType) => {
    const newId = `mod-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    let newMod: APlusModule = {
      id: newId,
      type,
      title: '',
      description: '',
      imageUrl: '',
    };

    if (type === 'hero_banner') {
      newMod.subtitle = '';
      newMod.badgeText = '';
    } else if (type === 'image_text_split') {
      newMod.imagePosition = 'left';
      newMod.badgeText = '';
    } else if (type === 'feature_cards_3' || type === 'feature_cards_4') {
      // The builder edits the banner image, heading and description; cards start empty.
      newMod.cards = [];
    } else if (type === 'lifestyle_gallery') {
      newMod.imageUrl = '';
      newMod.secondaryImageUrl = '';
      newMod.tertiaryImageUrl = '';
    } else if (type === 'craftsmanship_story') {
      // Facts start empty: only numbers the seller can stand behind are shown.
      newMod.stats = [];
    } else if (type === 'feature_carousel') {
      newMod.cards = [0, 1, 2].map((i) => ({ id: `slide-${Date.now()}-${i}`, label: '', title: '', description: '', imageUrl: '' }));
    } else if (type === 'brand_story') {
      // Starts empty: shoppers should only ever read what the seller wrote.
      newMod.title = '';
    }

    onChange({
      ...aplusData,
      modules: [...(aplusData.modules || []), newMod],
    });
    setShowAddMenu(false);
    setHighlightedModuleId(newId);

    // Smoothly scroll down to the newly created module
    setTimeout(() => {
      const el = document.getElementById(newId);
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    }, 120);

    // Fade highlight after 3.5 seconds
    setTimeout(() => {
      setHighlightedModuleId((curr) => (curr === newId ? null : curr));
    }, 3500);
  };

  // Reorder module
  const handleMoveModule = (index: number, direction: 'up' | 'down') => {
    const to = direction === 'up' ? index - 1 : index + 1;
    if (to < 0 || to >= aplusData.modules.length) return;
    const copy = [...aplusData.modules];
    const [moved] = copy.splice(index, 1);
    copy.splice(to, 0, moved);
    onChange({ ...aplusData, modules: copy });
  };

  // Update specific module
  const handleUpdateModule = (index: number, updatedFields: Partial<APlusModule>) => {
    const copy = [...aplusData.modules];
    copy[index] = { ...copy[index], ...updatedFields };
    onChange({ ...aplusData, modules: copy });
  };

  // Delete module
  const handleDeleteModule = (index: number) => {
    const copy = aplusData.modules.filter((_, i) => i !== index);
    onChange({ ...aplusData, modules: copy });
  };

  // Remove all incomplete/empty modules
  const handleRemoveEmptyModules = () => {
    const cleaned = (aplusData.modules || []).filter((mod) => {
      if (mod.type === 'feature_cards_3' || mod.type === 'feature_cards_4') {
        const hasImg = (mod.cards || []).some((c) => Boolean(c.imageUrl?.trim())) || Boolean(mod.imageUrl?.trim());
        return hasImg;
      }
      if (mod.type === 'hero_banner') return Boolean(mod.imageUrl?.trim());
      if (mod.type === 'feature_carousel') return (mod.cards || []).some((c) => Boolean(c.imageUrl?.trim()));
      if (mod.type === 'lifestyle_gallery') {
        return Boolean(mod.imageUrl?.trim() || mod.secondaryImageUrl?.trim() || mod.tertiaryImageUrl?.trim());
      }
      return true;
    });
    onChange({ ...aplusData, modules: cleaned });
  };

  const hasIncompleteModules = (aplusData.modules || []).some((mod) => {
    if (mod.type === 'feature_cards_3' || mod.type === 'feature_cards_4') {
      return !(mod.cards || []).some((c) => Boolean(c.imageUrl?.trim())) && !mod.imageUrl?.trim();
    }
    if (mod.type === 'hero_banner') return !mod.imageUrl?.trim();
    if (mod.type === 'feature_carousel') return !(mod.cards || []).some((c) => Boolean(c.imageUrl?.trim()));
    return false;
  });

  return (
    <div className="space-y-6">
      {/* 1. Header Banner Styling Settings */}
      <div className="p-5 rounded-xl bg-[#F8F6FB] border border-[#E3DDEA] space-y-4">
        <div className="flex items-center gap-2 pb-2 border-b border-[#E3DDEA]">
          <Sliders className="h-4 w-4 text-[#6A35A8]" />
          <h4 className="text-xs font-bold text-[#0F1111]">
            Section heading
          </h4>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          {/* Header Title Choice */}
          <div className="space-y-1">
            <label className="block text-xs font-bold text-[#0F1111]">Heading</label>
            <select
              value={aplusData.headerTitle || 'FROM THE BRAND'}
              onChange={(e) => handleUpdateHeader('headerTitle', e.target.value)}
              className="w-full px-3 py-1.5 text-xs rounded-lg border border-[#E3DDEA] bg-white font-bold text-[#0F1111]"
            >
              <option value="FROM THE BRAND">FROM THE BRAND</option>
              <option value="FROM THE MAKER">FROM THE MAKER</option>
              <option value="FROM THE MANUFACTURER">FROM THE MANUFACTURER</option>
            </select>
          </div>

          {/* Header Theme / Gradient */}
          <div className="space-y-1">
            <label className="block text-xs font-bold text-[#0F1111]">Background</label>
            <select
              value={aplusData.headerStyle || 'clean_minimal'}
              onChange={(e) => handleUpdateHeader('headerStyle', e.target.value as APlusHeaderStyle)}
              className="w-full px-3 py-1.5 text-xs rounded-lg border border-[#E3DDEA] bg-white font-bold text-[#0F1111]"
            >
              <option value="clean_minimal">Plain, light</option>
              <option value="midnight_navy">Dark blue</option>
              <option value="maroon_luxury">Maroon</option>
              <option value="gold_heritage">Gold</option>
              <option value="emerald_artisanal">Green</option>
            </select>
          </div>

          {/* Subtitle */}
          <div className="space-y-1">
            <label className="block text-xs font-bold text-[#0F1111]">Line under the heading (optional)</label>
            <input
              type="text"
              value={aplusData.headerSubtitle || ''}
              onChange={(e) => handleUpdateHeader('headerSubtitle', e.target.value)}
              placeholder="For example: Made in Jaipur since 1998"
              className="w-full px-3 py-1.5 text-xs rounded-lg border border-[#E3DDEA] bg-white text-[#0F1111]"
            />
          </div>
        </div>
      </div>

      {/* 2. Active Modules List */}
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="text-xs font-bold text-[#565959]">
              {aplusData.modules?.length || 0} {(aplusData.modules?.length || 0) === 1 ? 'section' : 'sections'}
            </span>
            {hasIncompleteModules && (
              <button
                type="button"
                onClick={handleRemoveEmptyModules}
                className="px-2.5 py-0.5 rounded text-xs font-semibold text-rose-700 bg-rose-50 border border-rose-200 hover:bg-rose-100 transition-colors cursor-pointer"
                title="Remove modules that have no photos or content"
              >
                Remove empty sections
              </button>
            )}
          </div>
          <button
            type="button"
            onClick={() => setShowAddMenu(true)}
            className="px-3.5 py-1.5 rounded-lg bg-[#6A35A8] hover:bg-[#4F2585] text-white text-xs font-bold shadow-sm transition-all flex items-center gap-1.5"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Add a section</span>
          </button>
        </div>

        {(!aplusData.modules || aplusData.modules.length === 0) ? (
          <div className="py-10 border-2 border-dashed border-[#E3DDEA] rounded-xl text-center space-y-2 bg-[#F8F6FB]">
            <Layout className="h-8 w-8 text-[#565959]/40 mx-auto" />
            <p className="text-sm font-semibold text-[#0F1111]">No sections yet</p>
            <p className="text-sm text-[#565959]">Optional. Add a banner, a photo with text, or feature cards using your own photos.</p>
            <div className="flex items-center justify-center gap-3 pt-2">
              <button
                type="button"
                onClick={() => setShowAddMenu(true)}
                className="px-4 py-2 bg-[#3B1F5C] hover:bg-[#2C1745] text-white text-xs font-bold rounded-full shadow-sm flex items-center gap-1.5"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Add a section</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            {aplusData.modules.map((mod, idx) => {
              const isHighlighted = highlightedModuleId === mod.id;
              const isIncomplete =
                (mod.type === 'feature_cards_3' || mod.type === 'feature_cards_4')
                  ? !(mod.cards || []).some((c) => Boolean(c.imageUrl?.trim())) && !mod.imageUrl?.trim()
                  : mod.type === 'hero_banner'
                  ? !mod.imageUrl?.trim()
                  : mod.type === 'feature_carousel'
                  ? !(mod.cards || []).some((c) => Boolean(c.imageUrl?.trim()))
                  : false;
              return (
                <div
                  key={mod.id}
                  id={mod.id}
                  className={`rounded-xl border shadow-sm p-4 space-y-3.5 transition-all duration-500 ${
                    isHighlighted
                      ? 'bg-amber-50/50 border-[#6A35A8] ring-2 ring-[#6A35A8]/40 shadow-md scale-[1.01]'
                      : 'bg-white border-[#E3DDEA]'
                  }`}
                >
                  {/* Module Bar: Type Title & Reorder / Delete */}
                  <div className="flex items-center justify-between pb-2 border-b border-[#E3DDEA]">
                    <div className="flex items-center gap-2">
                      <span className={`w-5 h-5 rounded-full flex items-center justify-center font-bold text-[10px] ${
                        isHighlighted ? 'bg-[#6A35A8] text-white' : 'bg-[#6A35A8]/10 text-[#6A35A8]'
                      }`}>
                        {idx + 1}
                      </span>
                      <span className="text-xs font-bold text-[#0F1111]">
                        {mod.type.replace(/_/g, ' ')}
                      </span>
                      {isHighlighted && (
                        <span className="text-xs px-2 py-0.5 rounded-full bg-[#6A35A8] text-white font-extrabold animate-pulse">
                          Newly Added
                        </span>
                      )}
                      {isIncomplete && (
                        <span className="text-xs px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 font-medium">
                          Incomplete (Add photo or will be auto-omitted)
                        </span>
                      )}
                    </div>

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => handleMoveModule(idx, 'up')}
                      className="p-1 text-[#565959] hover:text-[#0F1111] disabled:opacity-30"
                      title="Move Up"
                    >
                      <ChevronUp className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === aplusData.modules.length - 1}
                      onClick={() => handleMoveModule(idx, 'down')}
                      className="p-1 text-[#565959] hover:text-[#0F1111] disabled:opacity-30"
                      title="Move Down"
                    >
                      <ChevronDown className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteModule(idx)}
                      className="p-1 text-rose-600 hover:text-rose-800 ml-1"
                      title="Remove Module"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>

                {/* Module Fields */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                  {/* Title */}
                  <div className="space-y-1">
                    <label className="block text-xs font-bold text-[#565959]">Module Heading</label>
                    <input
                      type="text"
                      value={mod.title || ''}
                      onChange={(e) => handleUpdateModule(idx, { title: e.target.value })}
                      placeholder="e.g. Master Weave Provenance"
                      className="w-full px-2.5 py-1.5 border border-[#E3DDEA] rounded-lg font-semibold bg-white"
                    />
                  </div>

                  {/* Image URL */}
                  {mod.type !== 'feature_carousel' && (
                  <div className="space-y-1">
                    <div className="flex items-center justify-between">
                      <label className="block text-xs font-bold text-[#565959]">
                        {mod.type === 'feature_cards_3' || mod.type === 'feature_cards_4'
                          ? 'One wide image instead of cards (optional)'
                          : 'Primary Image URL'}
                      </label>
                      <button
                        type="button"
                        onClick={() => openPickerForModule(idx, 'imageUrl')}
                        className="text-xs text-[#6A35A8] hover:underline font-bold flex items-center gap-1"
                      >
                        <FolderOpen className="w-3 h-3" />
                        <span>Media Library</span>
                      </button>
                    </div>
                    <input
                      type="url"
                      value={mod.imageUrl || ''}
                      onChange={(e) => handleUpdateModule(idx, { imageUrl: e.target.value })}
                      placeholder="https://images.unsplash.com/..."
                      className="w-full px-2.5 py-1.5 border border-[#E3DDEA] rounded-lg tabular-nums text-xs bg-white"
                    />
                  </div>
                  )}

                  {/* Subtitle / Badge (if applicable) */}
                  {(mod.type === 'hero_banner' || mod.type === 'image_text_split') && (
                    <>
                      <div className="space-y-1">
                        <label className="block text-xs font-bold text-[#565959]">Subtitle</label>
                        <input
                          type="text"
                          value={mod.subtitle || ''}
                          onChange={(e) => handleUpdateModule(idx, { subtitle: e.target.value })}
                          placeholder="Optional"
                          className="w-full px-2.5 py-1.5 border border-[#E3DDEA] rounded-lg bg-white"
                        />
                      </div>
                      <div className="space-y-1">
                        <label className="block text-xs font-bold text-[#565959]">Badge Tag</label>
                        <input
                          type="text"
                          value={mod.badgeText || ''}
                          onChange={(e) => handleUpdateModule(idx, { badgeText: e.target.value })}
                          placeholder="e.g. 100% PURE SILK"
                          className="w-full px-2.5 py-1.5 border border-[#E3DDEA] rounded-lg bg-white"
                        />
                      </div>
                    </>
                  )}

                  {/* Image Position Toggle for Split Layout */}
                  {mod.type === 'image_text_split' && (
                    <div className="space-y-1">
                      <label className="block text-xs font-bold text-[#565959]">Image Alignment</label>
                      <select
                        value={mod.imagePosition || 'left'}
                        onChange={(e) => handleUpdateModule(idx, { imagePosition: e.target.value as 'left' | 'right' })}
                        className="w-full px-2.5 py-1.5 border border-[#E3DDEA] rounded-lg bg-white"
                      >
                        <option value="left">Image on Left, Text on Right</option>
                        <option value="right">Text on Left, Image on Right</option>
                      </select>
                    </div>
                  )}

                  {/* Description / Story */}
                  {(mod.type === 'image_text_split' ||
                    mod.type === 'craftsmanship_story' ||
                    mod.type === 'feature_cards_3' ||
                    mod.type === 'feature_cards_4' ||
                    mod.type === 'brand_story') && (
                    <div className="md:col-span-2 space-y-1">
                      <label className="block text-xs font-bold text-[#565959]">
                        {mod.type === 'brand_story'
                          ? 'Your story (who you are, what you make and how)'
                          : `Description${mod.type === 'feature_cards_3' || mod.type === 'feature_cards_4' ? ' (optional, shown under the heading)' : ''}`}
                      </label>
                      <textarea
                        rows={3}
                        value={mod.description || ''}
                        onChange={(e) => handleUpdateModule(idx, { description: e.target.value })}
                        placeholder="e.g. Auto-cleans the outdoor unit every 8 hours for steady cooling."
                        className="w-full px-2.5 py-1.5 border border-[#E3DDEA] rounded-lg bg-white"
                      />
                    </div>
                  )}

                  {/* Feature carousel: tab name, photo, heading and text for each slide */}
                  {mod.type === 'feature_carousel' && (
                    <div className="md:col-span-2 space-y-3">
                      <p className="text-xs font-bold text-[#565959]">
                        Slides (2 to 6). Wide photos such as 1464 × 600 look best; keep the left side calm so the text stays readable.
                      </p>
                      {(mod.cards || []).map((slide, si) => (
                        <div key={slide.id || si} className="grid grid-cols-1 gap-3 rounded-xl border border-[#E3DDEA] bg-white p-3 sm:grid-cols-[160px_1fr]">
                          <div className="space-y-2">
                            {slide.imageUrl ? (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img src={slide.imageUrl} alt="" className="aspect-[16/9] w-full rounded-lg bg-[#F8F6FB] object-cover" />
                            ) : (
                              <div className="grid aspect-[16/9] w-full place-items-center rounded-lg border border-dashed border-[#E3DDEA] bg-[#F8F6FB] text-xs text-[#565959]">
                                No photo yet
                              </div>
                            )}
                            <button
                              type="button"
                              onClick={() => openPickerForModule(idx, `card:${si}`)}
                              className="flex items-center gap-1 text-xs font-bold text-[#6A35A8] hover:underline"
                            >
                              <FolderOpen className="h-3 w-3" />
                              <span>Media Library</span>
                            </button>
                          </div>
                          <div className="space-y-2">
                            <div className="flex items-center justify-between">
                              <span className="text-xs font-bold text-[#0F1111]">Slide {si + 1}</span>
                              {(mod.cards || []).length > 2 && (
                                <button
                                  type="button"
                                  onClick={() => handleUpdateModule(idx, { cards: (mod.cards || []).filter((_, k) => k !== si) })}
                                  className="text-xs font-semibold text-[#B12704] hover:underline"
                                >
                                  Remove slide
                                </button>
                              )}
                            </div>
                            <input
                              type="url"
                              value={slide.imageUrl || ''}
                              onChange={(e) => handleUpdateCard(idx, si, { imageUrl: e.target.value })}
                              placeholder="Photo link, or pick from Media Library"
                              aria-label={`Slide ${si + 1} photo link`}
                              className="w-full rounded-lg border border-[#E3DDEA] bg-white px-2.5 py-1.5 text-xs"
                            />
                            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                              <input
                                type="text"
                                maxLength={30}
                                value={slide.label || ''}
                                onChange={(e) => handleUpdateCard(idx, si, { label: e.target.value })}
                                placeholder="Tab name, e.g. Carrying case"
                                aria-label={`Slide ${si + 1} tab name`}
                                className="w-full rounded-lg border border-[#E3DDEA] bg-white px-2.5 py-1.5 text-sm"
                              />
                              <input
                                type="text"
                                maxLength={60}
                                value={slide.title || ''}
                                onChange={(e) => handleUpdateCard(idx, si, { title: e.target.value })}
                                placeholder="Heading, e.g. Premium carrying case"
                                aria-label={`Slide ${si + 1} heading`}
                                className="w-full rounded-lg border border-[#E3DDEA] bg-white px-2.5 py-1.5 text-sm font-semibold"
                              />
                            </div>
                            <textarea
                              rows={2}
                              maxLength={240}
                              value={slide.description || ''}
                              onChange={(e) => handleUpdateCard(idx, si, { description: e.target.value })}
                              placeholder="Two or three lines about this feature"
                              aria-label={`Slide ${si + 1} text`}
                              className="w-full rounded-lg border border-[#E3DDEA] bg-white px-2.5 py-1.5 text-xs"
                            />
                          </div>
                        </div>
                      ))}
                      {(mod.cards || []).length < 6 && (
                        <button
                          type="button"
                          onClick={() =>
                            handleUpdateModule(idx, {
                              cards: [
                                ...(mod.cards || []),
                                { id: `slide-${Date.now()}`, label: '', title: '', description: '', imageUrl: '' },
                              ],
                            })
                          }
                          className="inline-flex items-center gap-1 text-sm font-semibold text-[#6A35A8] hover:underline"
                        >
                          <Plus className="h-4 w-4" /> Add a slide
                        </button>
                      )}
                    </div>
                  )}

                  {/* Feature cards: a photo, title and short text for each card */}
                  {(mod.type === 'feature_cards_3' || mod.type === 'feature_cards_4') && (
                    <div className="md:col-span-2 space-y-2">
                      <p className="text-xs font-bold text-[#565959]">
                        Cards (each with its own photo, title and text; square photos such as 600 × 600 look best)
                      </p>
                      <div className={`grid grid-cols-1 gap-3 ${mod.type === 'feature_cards_4' ? 'sm:grid-cols-2 xl:grid-cols-4' : 'sm:grid-cols-3'}`}>
                        {Array.from({ length: mod.type === 'feature_cards_4' ? 4 : 3 }, (_, ci) => {
                          const card = (mod.cards || [])[ci] || { id: '', title: '', description: '', imageUrl: '' };
                          return (
                            <div key={ci} className="space-y-2 rounded-xl border border-[#E3DDEA] bg-white p-3">
                              <div className="flex items-center justify-between">
                                <span className="text-xs font-bold text-[#0F1111]">Card {ci + 1}</span>
                                <button
                                  type="button"
                                  onClick={() => openPickerForModule(idx, `card:${ci}`)}
                                  className="flex items-center gap-1 text-xs font-bold text-[#6A35A8] hover:underline"
                                >
                                  <FolderOpen className="h-3 w-3" />
                                  <span>Media Library</span>
                                </button>
                              </div>
                              {card.imageUrl ? (
                                // eslint-disable-next-line @next/next/no-img-element
                                <img src={card.imageUrl} alt="" className="aspect-square w-full rounded-lg bg-[#F8F6FB] object-cover" />
                              ) : (
                                <div className="grid aspect-square w-full place-items-center rounded-lg border border-dashed border-[#E3DDEA] bg-[#F8F6FB] text-xs text-[#565959]">
                                  No photo yet
                                </div>
                              )}
                              <input
                                type="url"
                                value={card.imageUrl || ''}
                                onChange={(e) => handleUpdateCard(idx, ci, { imageUrl: e.target.value })}
                                placeholder="Photo link, or pick from Media Library"
                                aria-label={`Card ${ci + 1} photo link`}
                                className="w-full rounded-lg border border-[#E3DDEA] bg-white px-2.5 py-1.5 text-xs"
                              />
                              <input
                                type="text"
                                maxLength={40}
                                value={card.title || ''}
                                onChange={(e) => handleUpdateCard(idx, ci, { title: e.target.value })}
                                placeholder="Title, e.g. Rich graphics"
                                aria-label={`Card ${ci + 1} title`}
                                className="w-full rounded-lg border border-[#E3DDEA] bg-white px-2.5 py-1.5 text-sm font-semibold"
                              />
                              <textarea
                                rows={3}
                                maxLength={200}
                                value={card.description || ''}
                                onChange={(e) => handleUpdateCard(idx, ci, { description: e.target.value })}
                                placeholder="Two or three lines about this feature"
                                aria-label={`Card ${ci + 1} text`}
                                className="w-full rounded-lg border border-[#E3DDEA] bg-white px-2.5 py-1.5 text-xs"
                              />
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Craftsmanship: up to three key facts the seller enters */}
                  {mod.type === 'craftsmanship_story' && (
                    <div className="md:col-span-2 space-y-2">
                      <label className="block text-xs font-bold text-[#565959]">
                        Key facts (optional, up to 3), e.g. Weaving time: 4 days, Fabric: Pure silk
                      </label>
                      {[0, 1, 2].map((i) => {
                        const stat = (mod.stats || [])[i] || { label: '', value: '' };
                        const setStat = (patch: Partial<{ label: string; value: string }>) => {
                          const next = [0, 1, 2].map((j) => (mod.stats || [])[j] || { label: '', value: '' });
                          next[i] = { ...next[i], ...patch };
                          // Keep all three slots so typing in one never shifts the others; empty facts aren't shown to shoppers.
                          handleUpdateModule(idx, { stats: next });
                        };
                        return (
                          <div key={i} className="grid grid-cols-2 gap-2">
                            <input
                              type="text"
                              maxLength={30}
                              value={stat.label}
                              onChange={(e) => setStat({ label: e.target.value })}
                              placeholder="Label, e.g. Weaving time"
                              aria-label={`Fact ${i + 1} label`}
                              className="w-full px-2.5 py-1.5 border border-[#E3DDEA] rounded-lg bg-white"
                            />
                            <input
                              type="text"
                              maxLength={30}
                              value={stat.value}
                              onChange={(e) => setStat({ value: e.target.value })}
                              placeholder="Value, e.g. 4 days"
                              aria-label={`Fact ${i + 1} value`}
                              className="w-full px-2.5 py-1.5 border border-[#E3DDEA] rounded-lg bg-white"
                            />
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {/* Brand story facts and an optional quote */}
                  {mod.type === 'brand_story' && (
                    <>
                      <div className="space-y-1">
                        <label className="block text-xs font-bold text-[#565959]">Since (optional)</label>
                        <input
                          type="text"
                          maxLength={20}
                          value={mod.since || ''}
                          onChange={(e) => handleUpdateModule(idx, { since: e.target.value })}
                          placeholder="e.g. 2015"
                          className="w-full px-2.5 py-1.5 border border-[#E3DDEA] rounded-lg bg-white"
                        />
                      </div>
                      <div className="space-y-1">
                        <label className="block text-xs font-bold text-[#565959]">Based in (optional)</label>
                        <input
                          type="text"
                          maxLength={60}
                          value={mod.location || ''}
                          onChange={(e) => handleUpdateModule(idx, { location: e.target.value })}
                          placeholder="e.g. Jaipur, Rajasthan"
                          className="w-full px-2.5 py-1.5 border border-[#E3DDEA] rounded-lg bg-white"
                        />
                      </div>
                      <div className="md:col-span-2 space-y-1">
                        <label className="block text-xs font-bold text-[#565959]">Quote (optional)</label>
                        <textarea
                          rows={2}
                          maxLength={300}
                          value={mod.quote || ''}
                          onChange={(e) => handleUpdateModule(idx, { quote: e.target.value })}
                          placeholder="Something you or your founder actually says about the work"
                          className="w-full px-2.5 py-1.5 border border-[#E3DDEA] rounded-lg bg-white italic"
                        />
                      </div>
                      <div className="space-y-1">
                        <label className="block text-xs font-bold text-[#565959]">Who said it</label>
                        <input
                          type="text"
                          maxLength={80}
                          value={mod.author || ''}
                          onChange={(e) => handleUpdateModule(idx, { author: e.target.value })}
                          placeholder="e.g. Meera Singh, founder"
                          className="w-full px-2.5 py-1.5 border border-[#E3DDEA] rounded-lg bg-white"
                        />
                      </div>
                    </>
                  )}
                </div>
              </div>
            );
          })}
          </div>
        )}
      </div>

      {/* 3. Add Module Dialog / Menu */}
      {showAddMenu && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-xl max-w-xl w-full p-6 shadow-2xl border border-[#E3DDEA] space-y-4 max-h-[85vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-[#E3DDEA]">
              <div>
                <h3 className="font-headline font-bold text-base text-[#0F1111]">
                  Add a section
                </h3>
                <p className="text-xs text-[#565959]">
                  Pick a layout. You fill in the photos and text.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowAddMenu(false)}
                className="text-[#565959] hover:text-[#0F1111] font-bold text-sm px-2 py-1"
              >
                ✕
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {MODULE_DEFINITIONS.map((def) => {
                const IconComponent = def.icon;
                return (
                  <button
                    key={def.type}
                    type="button"
                    onClick={() => handleAddModule(def.type)}
                    className="p-3 rounded-xl border border-[#E3DDEA] hover:border-[#6A35A8] hover:bg-[#6A35A8]/5 text-left transition-all group flex flex-col justify-between"
                  >
                    <div>
                      <div className="w-8 h-8 rounded-lg bg-[#6A35A8]/10 text-[#6A35A8] flex items-center justify-center mb-2 group-hover:scale-105 transition-transform">
                        <IconComponent className="h-4 w-4" />
                      </div>
                      <h4 className="font-bold text-xs text-[#0F1111] group-hover:text-[#6A35A8]">
                        {def.title}
                      </h4>
                      <p className="text-xs text-[#565959] mt-0.5 line-clamp-2">
                        {def.desc}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Central Media Manager Picker Modal */}
      <MediaPickerModal
        isOpen={isMediaModalOpen}
        onClose={() => setIsMediaModalOpen(false)}
        onSelect={handleSelectModuleMedia}
        allowedCategory="APLUS_CONTENT"
        title="Choose a photo"
      />
    </div>
  );
}
