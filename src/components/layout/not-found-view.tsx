import Link from 'next/link';
import { Search } from 'lucide-react';
import { NotFoundIllustration } from './not-found-illustration';

const DEPARTMENTS = [
  { name: 'Fashion', href: '/fashion' },
  { name: 'Mobiles', href: '/mobiles' },
  { name: 'Electronics', href: '/electronics' },
  { name: 'Appliances', href: '/appliances' },
  { name: 'Books', href: '/books' },
  { name: 'New arrivals', href: '/products?sort=newest' },
];

/** The "not found" screen: what happened, a search box, and ways back into the store. */
export function NotFoundView({ title, message }: { title: string; message: string }) {
  return (
    <section className="mx-auto grid min-h-[60vh] max-w-6xl items-center gap-10 px-5 py-14 sm:py-20 lg:grid-cols-[minmax(0,1fr)_minmax(0,0.9fr)]">
      <div>
        <p
          aria-hidden="true"
          className="font-brand text-[6rem] font-semibold leading-none tracking-tight text-[#E6DEF0] [font-stretch:80%] dark:text-[#3A2E4D] sm:text-[8.5rem]"
        >
          404<span className="text-[#FFD814]">.</span>
        </p>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight text-[#3B1F5C] sm:text-4xl">{title}</h1>
        <p className="mt-3 max-w-xl text-base leading-relaxed text-[#565959]">{message}</p>

        <form
          action="/products"
          method="get"
          role="search"
          className="mt-8 flex h-12 w-full max-w-xl items-center rounded-full bg-white pl-4 pr-1 ring-1 ring-[#E3DDEA] focus-within:ring-2 focus-within:ring-[#6A35A8]"
        >
          <Search className="h-4 w-4 shrink-0 text-[#565959]" aria-hidden="true" />
          <label htmlFor="not-found-search" className="sr-only">
            Search Vyntra
          </label>
          <input
            id="not-found-search"
            name="search"
            type="search"
            placeholder="Search for products, brands and more"
            className="h-full min-w-0 flex-1 bg-transparent px-3 text-sm text-[#0F1111] outline-none placeholder:text-[#767676]"
          />
          <button type="submit" className="h-10 rounded-full bg-[#FFD814] px-5 text-sm font-semibold text-[#0F1111] hover:bg-[#F7CA00]">
            Search
          </button>
        </form>

        <div className="mt-8 flex flex-wrap items-center gap-2">
          <Link href="/" className="rounded-full bg-[#3B1F5C] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#2C1745]">
            Go to the home page
          </Link>
          {DEPARTMENTS.map((d) => (
            <Link
              key={d.href}
              href={d.href}
              className="rounded-full px-4 py-2.5 text-sm font-medium text-[#3B1F5C] ring-1 ring-[#E3DDEA] hover:bg-[#F6F3F9]"
            >
              {d.name}
            </Link>
          ))}
        </div>
      </div>

      <NotFoundIllustration className="mx-auto w-full max-w-[460px] lg:max-w-none" />
    </section>
  );
}
