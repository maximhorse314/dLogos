// Mock AsyncStorage for Storybook
export const getItem = () => Promise.resolve(null);
export const setItem = () => Promise.resolve();
export const removeItem = () => Promise.resolve();
export const clear = () => Promise.resolve();
export const getAllKeys = () => Promise.resolve([]);
export const multiGet = () => Promise.resolve([]);
export const multiSet = () => Promise.resolve();
export const multiRemove = () => Promise.resolve();
export const multiMerge = () => Promise.resolve();

export default {
  getItem,
  setItem,
  removeItem,
  clear,
  getAllKeys,
  multiGet,
  multiSet,
  multiRemove,
  multiMerge,
};
