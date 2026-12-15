"use client";

import { createContext, useContext, useEffect, useState, type Dispatch, type ReactNode, type SetStateAction } from "react";
import type { registrationFields } from "./content";

export type FieldName = keyof typeof registrationFields;

export type PhotoSelection = { file: File; url: string; error?: never } | { error: string; file?: never; url?: never };

type Draft = {
  values: Partial<Record<FieldName, string>>;
  photos: [PhotoSelection?, PhotoSelection?];
  accepted: boolean;
  instagramConfirmed?: boolean;
  instagramProfileUrl?: string;
  photoUsageConsent?: boolean;
};

type SharedRegistration = {
  returning: boolean;
  toggleMode: () => void;
  clearDrafts: () => void;
  draft: Draft;
  setDraft: Dispatch<SetStateAction<Draft>>;
};

const RegistrationContext = createContext<SharedRegistration | null>(null);

function useReleasePhotoUrl(url?: string) {
  useEffect(() => {
    if (url) return () => URL.revokeObjectURL(url);
  }, [url]);
}

function useDraft() {
  const [draft, setDraft] = useState<Draft>({ values: {}, photos: [], accepted: false });
  useReleasePhotoUrl(draft.photos[0]?.url);
  useReleasePhotoUrl(draft.photos[1]?.url);
  return [draft, setDraft] as const;
}

export function RegistrationDraftProvider({ children }: { children: ReactNode }) {
  const [returning, setReturning] = useState(false);
  const [firstDraft, setFirstDraft] = useDraft();
  const [returningDraft, setReturningDraft] = useDraft();

  return (
    <RegistrationContext.Provider value={{
      returning,
      toggleMode: () => setReturning((current) => !current),
      clearDrafts: () => {
        setFirstDraft({ values:{},photos:[],accepted:false });
        setReturningDraft({ values:{},photos:[],accepted:false });
      },
      draft: returning ? returningDraft : firstDraft,
      setDraft: returning ? setReturningDraft : setFirstDraft,
    }}>
      {children}
    </RegistrationContext.Provider>
  );
}

export function useRegistrationDraft() {
  const registration = useContext(RegistrationContext);
  if (!registration) throw new Error("Registration requires a shared draft provider.");
  return registration;
}
