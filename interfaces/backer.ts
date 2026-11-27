// interfaces
import type { Logo } from "./logo";

export interface Backer {
  id: number;
  created_at: string;
  logo_id: string;
  backer_address: string;
  amount: string;
  amounts: Array<{ usdPrice: string; amount: string }>;
  backer_id: string;
  transaction_hash: string;
  message: string;
  usdPrice: string;
  status: 0 | 1 | 2;
}

export interface LogoBackerAmount {
  backer_address: string;
  amount: string;
  transaction_hash: string;
  message: string;
  status: number;
  usdPrice: string;
  created_at: string;
}

export interface LogoBacker {
  logo_id: string;
  backer_address: string;
  count: number;
  amounts: Array<LogoBackerAmount>;
  amount: string;
  usdPrice: string;
  status: 0 | 1 | 2;
}

export interface BackerWithFund extends Backer {
  logos: Logo;
}

export interface BackerLogoInContract {
  addr: string;
  amount: bigint;
  isDitributed: false;
  votesToReject: boolean;
}
