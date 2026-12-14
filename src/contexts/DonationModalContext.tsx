import { createContext, useContext, useState, ReactNode, useCallback } from 'react';

/** A player or coach the gift is made in honor of, picked from a roster card. */
export interface DonationHonoree {
  name: string;
  team: 'youth' | 'adult';
}

interface DonationModalContextType {
  isOpen: boolean;
  initialAmount?: number;
  eventTag?: string;
  honoree?: DonationHonoree;
  openModal: (amount?: number, eventTag?: string, honoree?: DonationHonoree) => void;
  closeModal: () => void;
}

const DonationModalContext = createContext<DonationModalContextType | undefined>(undefined);

export const DonationModalProvider = ({ children }: { children: ReactNode }) => {
  const [isOpen, setIsOpen] = useState(false);
  const [initialAmount, setInitialAmount] = useState<number | undefined>(undefined);
  const [eventTag, setEventTag] = useState<string | undefined>(undefined);
  const [honoree, setHonoree] = useState<DonationHonoree | undefined>(undefined);

  const openModal = useCallback((amount?: number, tag?: string, forHonoree?: DonationHonoree) => {
    setInitialAmount(amount);
    setEventTag(tag);
    setHonoree(forHonoree);
    setIsOpen(true);
  }, []);

  const closeModal = useCallback(() => {
    setIsOpen(false);
    setInitialAmount(undefined);
    setEventTag(undefined);
    setHonoree(undefined);
  }, []);

  return (
    <DonationModalContext.Provider value={{ isOpen, initialAmount, eventTag, honoree, openModal, closeModal }}>
      {children}
    </DonationModalContext.Provider>
  );
};

export const useDonationModal = () => {
  const context = useContext(DonationModalContext);
  if (!context) {
    throw new Error('useDonationModal must be used within DonationModalProvider');
  }
  return context;
};
