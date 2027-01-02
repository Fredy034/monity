const KEY = 'monity.pendingEmail';

/** Carries the email to the next screen of the same tab without writing it in the address. */
export const pendingEmail = {
  save: (email: string) => {
    try {
      window.sessionStorage.setItem(KEY, email);
    } catch {
      // Without storage, the person writes it again.
    }
  },
  read: () => {
    try {
      return window.sessionStorage.getItem(KEY) ?? '';
    } catch {
      return '';
    }
  },
  clear: () => {
    try {
      window.sessionStorage.removeItem(KEY);
    } catch {
      // Nothing was saved.
    }
  },
};
