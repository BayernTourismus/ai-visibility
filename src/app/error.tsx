'use client';
import { Button } from '@/components/ui/button';
export default function Error({ reset }: { reset: () => void }) {
  return (
    <main className="error-screen">
      <h1>Die Ansicht konnte nicht geladen werden.</h1>
      <p>Bitte versuche es erneut. Deine gespeicherten Daten bleiben erhalten.</p>
      <Button onClick={reset}>Erneut versuchen</Button>
    </main>
  );
}
