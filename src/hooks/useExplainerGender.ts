import { useEffect, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { normalizeGender, type ExplainerGender } from '@/lib/explainerText';

const cache = new Map<string, ExplainerGender>();

/** The signed-in account's gender for explainer texts; male until known. */
export function useExplainerGender(userId: string | null | undefined): ExplainerGender {
  const [gender, setGender] = useState<ExplainerGender>(() => (userId && cache.get(userId)) || 'male');
  useEffect(() => {
    if (!userId) { setGender('male'); return; }
    const known = cache.get(userId);
    if (known) { setGender(known); return; }
    let alive = true;
    void supabase.from('profiles').select('gender').eq('id', userId).maybeSingle().then(({ data }) => {
      const value = normalizeGender(data?.gender);
      cache.set(userId, value);
      if (alive) setGender(value);
    });
    return () => { alive = false; };
  }, [userId]);
  return gender;
}
