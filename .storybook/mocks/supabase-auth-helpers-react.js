// Mock @supabase/auth-helpers-react for Storybook
import React from 'react';

export const SessionContextProvider = ({ children }) => {
  return React.createElement(React.Fragment, null, children);
};

export const useSessionContext = () => ({
  isLoading: false,
  session: null,
  error: null,
  supabaseClient: null,
});

export const useSupabaseClient = () => null;

export const useUser = () => null;

export const useSession = () => null;

