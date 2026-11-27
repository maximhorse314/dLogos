// Mock wagmi for Storybook
import React from 'react';

export const WagmiProvider = ({ children }) => {
  return React.createElement(React.Fragment, null, children);
};

export const useAccount = () => ({
  address: undefined,
  isConnected: false,
  isConnecting: false,
  isDisconnected: true,
  status: 'disconnected',
});

export const useConnect = () => ({
  connect: () => {},
  connectors: [],
  error: null,
  isLoading: false,
  pendingConnector: null,
});

export const useDisconnect = () => ({
  disconnect: () => {},
});

export const useBalance = () => ({
  data: null,
  isLoading: false,
});

export const useSwitchChain = () => ({
  switchChain: () => {},
  chains: [],
});

// Export other commonly used wagmi exports
export const createConfig = () => ({});
export const http = () => ({});
export const base = { id: 8453, name: 'Base' };

