export interface Speaker {
  addr: string;
  fee: bigint;
  provider: string;
  handle: string;
  status: SpeakerStatus;
}

export enum SpeakerStatus {
  PENDING,
  ACCEPTED,
  DECLINED,
}
