import { useCallback } from 'react';
import { apiStreamText } from '@/api/client';

export function useAiStream() {
  const streamText = useCallback(async (
    path: string,
    body: Record<string, unknown>,
    onContent?: (content: string) => void
  ) => {
    return apiStreamText(path, {
      method: 'POST',
      body: JSON.stringify(body),
    }, onContent);
  }, []);

  return { streamText };
}
