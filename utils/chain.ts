// constants
import { BASE_CHAIN_ID } from "../constants";

export const isMainnet =
  process.env.NEXT_PUBLIC_CHAIN_ID === BASE_CHAIN_ID.toString();
