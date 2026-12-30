import { BookOpen } from 'lucide-react';
import { SophieBusinessKnowledgePanel } from '@/tabs/SophieBusinessKnowledgePanel';

/** Business information and sales-agent knowledge controls. Email remains in its backend service. */
export function SophieInboxTab() {
  return (
    <section className="space-y-4">
      <header className="flex flex-wrap items-center gap-3">
        <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-primary/10 text-primary"><BookOpen className="h-5 w-5" /></span>
        <div>
          <h1 className="text-2xl font-semibold text-foreground">Business information</h1>
          <p className="mt-1 text-sm text-muted-foreground">Manage the approved product information, fact cards, plan prices and call scripts used by the Sales Agent.</p>
        </div>
      </header>
      <SophieBusinessKnowledgePanel />
    </section>
  );
}
