import { defineBackgroundJob } from "../defineBackgroundJob";
import { config } from "../../config";
import { runAdminWriteWork, type AdminWritePayload } from "../handlers/adminWrite";
import type { WriteOp } from "../../services/writes/validate";

export interface AdminWriteBody {
  operations: WriteOp[];
}

export const adminWriteJob = defineBackgroundJob<AdminWriteBody, AdminWritePayload>({
  type: "admin-write",
  concurrency: config.queueConcurrency,
  work: runAdminWriteWork,
});
