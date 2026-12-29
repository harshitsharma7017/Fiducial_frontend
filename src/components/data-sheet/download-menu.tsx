'use client';

import { useMutation } from '@tanstack/react-query';
import { ChevronDown, Download, LoaderCircle } from 'lucide-react';
import type { ReactNode } from 'react';
import { errorMessage } from '@/components/states';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { toast } from '@/hooks/use-toast';
import { apiDownload, saveFile } from '@/lib/api-client';

export interface DownloadChoice {
  label: string;
  path: string;
  fallbackName: string;
}

/** One button for a document that comes in several forms. */
export function DownloadMenu({
  choices,
  children,
  size,
}: {
  choices: readonly DownloadChoice[];
  children: ReactNode;
  size?: 'sm';
}) {
  const download = useMutation({
    mutationFn: (choice: DownloadChoice) => apiDownload(choice.path, choice.fallbackName),
    onSuccess: saveFile,
    onError: (error) =>
      toast({ title: 'Download failed', description: errorMessage(error), variant: 'destructive' }),
  });
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button type="button" variant="outline" size={size} disabled={download.isPending}>
          {download.isPending ? (
            <LoaderCircle className="animate-spin" aria-hidden="true" />
          ) : (
            <Download aria-hidden="true" />
          )}
          {children}
          <ChevronDown aria-hidden="true" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start">
        {choices.map((choice) => (
          <DropdownMenuItem key={choice.label} onSelect={() => download.mutate(choice)}>
            {choice.label}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
