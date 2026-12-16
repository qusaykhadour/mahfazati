import { createContext } from 'react';

// The rail can ask the existing gate to lock. It cannot grant an unlock.
export const LockAction = createContext<(() => void) | null>(null);
