// Mock jws for Storybook
// This prevents the actual jws library from loading which requires Node.js modules

export const sign = () => '';
export const verify = () => false;
export const decode = () => null;

const jws = {
  sign,
  verify,
  decode,
};

export default jws;

