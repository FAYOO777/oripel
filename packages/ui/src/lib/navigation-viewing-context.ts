import {
  createContext,
  useContext,
  type Dispatch,
  type SetStateAction,
} from 'react';

export interface NavigationViewingValue {
  viewing: string;
  setViewing: Dispatch<SetStateAction<string>>;
}

export const NavigationViewingContext =
  createContext<NavigationViewingValue | null>(null);

export function useNavigationViewing() {
  return useContext(NavigationViewingContext);
}
