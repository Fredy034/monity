'use client';

import {
  createContext,
  useContext,
  useEffect,
  useState,
  type Dispatch,
  type ReactNode,
  type SetStateAction,
} from 'react';

const FINANCIAL_PRIVACY_STORAGE_KEY = 'monity.finance.valuesHidden';

type FinancialPrivacyContextValue = {
  isHidden: boolean;
  isReady: boolean;
  shouldMask: boolean;
  setIsHidden: Dispatch<SetStateAction<boolean>>;
};

const FinancialPrivacyContext = createContext<FinancialPrivacyContextValue | null>(null);

export function FinancialPrivacyProvider({ children }: { children: ReactNode }) {
  const [isHidden, setIsHidden] = useState(false);
  const [isReady, setIsReady] = useState(false);

  useEffect(() => {
    try {
      setIsHidden(window.localStorage.getItem(FINANCIAL_PRIVACY_STORAGE_KEY) === '1');
    } catch {
      setIsHidden(false);
    } finally {
      setIsReady(true);
    }
  }, []);

  useEffect(() => {
    if (!isReady) return;

    try {
      window.localStorage.setItem(FINANCIAL_PRIVACY_STORAGE_KEY, isHidden ? '1' : '0');
    } catch {
      // Keep the preference active for the current session when storage is unavailable.
    }
  }, [isHidden, isReady]);

  return (
    <FinancialPrivacyContext.Provider value={{ isHidden, isReady, shouldMask: !isReady || isHidden, setIsHidden }}>
      {children}
    </FinancialPrivacyContext.Provider>
  );
}

export function useFinancialPrivacy() {
  const context = useContext(FinancialPrivacyContext);
  if (!context) throw new Error('useFinancialPrivacy must be used within FinancialPrivacyProvider');
  return context;
}
