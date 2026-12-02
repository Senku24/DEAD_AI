import { BrandMark } from '@/components/brand/BrandMark';

export default function HomePage() {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-6 px-4">
      <BrandMark size={96} />
      <h1 className="font-display text-5xl font-medium tracking-tight">DEAD AIR</h1>
    </main>
  );
}
