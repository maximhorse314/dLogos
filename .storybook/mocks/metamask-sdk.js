// Mock MetaMask SDK for Storybook
export const MetaMaskSDK = class {
  constructor() {
    this.connected = false;
    this.accounts = [];
  }
  
  connect() {
    return Promise.resolve({ accounts: ['0x1234567890123456789012345678901234567890'] });
  }
  
  disconnect() {
    return Promise.resolve();
  }
  
  request() {
    return Promise.resolve();
  }
  
  on() {}
  off() {}
  removeAllListeners() {}
};

export const MetaMaskProvider = ({ children }) => children;
export const useSDK = () => ({
  connected: false,
  connecting: false,
  account: null,
  chainId: null,
  sdk: new MetaMaskSDK(),
  connect: () => Promise.resolve(),
  disconnect: () => Promise.resolve(),
  request: () => Promise.resolve(),
});

export default MetaMaskSDK;
