import { Inbox } from 'lucide-react';

export function ImportPoolPlaceholder({
  title,
  description,
}: {
  title: string;
  description: string;
}) {
  return (
    <div className="flex h-full w-full items-center justify-center px-6 text-center">
      <div className="max-w-[360px]">
        <Inbox className="mx-auto mb-4 h-14 w-14 text-muted-foreground opacity-20" />
        <div className="text-base font-medium text-foreground">{title}</div>
        <div className="mt-2 text-[12px] leading-5 text-muted-foreground">{description}</div>
      </div>
    </div>
  );
}
