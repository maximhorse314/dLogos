interface ErrorWithShortMessage extends Error {
  shortMessage: string;
}

interface Props {
  errorPrepare?: Error | null;
  errorWrite?: Error | null;
  errorWaitForTransaction?: Error | null;
  isShort?: boolean;
  showTransactionRejectedByUserError?: boolean;
}

const BlockchainError = ({
  errorPrepare = null,
  errorWrite = null,
  errorWaitForTransaction = null,
  isShort = true,
  showTransactionRejectedByUserError = false,
}: Props) => {
  if (
    errorPrepare === null ||
    errorWrite === null ||
    errorWaitForTransaction === null
  ) {
    return null;
  }

  let error = "Blockchain Error";

  if (errorPrepare) {
    error = isShort
      ? (errorPrepare as ErrorWithShortMessage).shortMessage
      : errorPrepare.message;
  } else if (errorWrite) {
    error = isShort
      ? (errorWrite as ErrorWithShortMessage).shortMessage
      : errorWrite.message;
  } else if (errorWaitForTransaction) {
    error = isShort
      ? (errorWaitForTransaction as ErrorWithShortMessage).shortMessage
      : errorWaitForTransaction.message;
  }

  if (
    showTransactionRejectedByUserError === false &&
    error.includes("User rejected the request.")
  ) {
    return null;
  }

  return <p className="text-red-500 text-center text-xs">{error}</p>;
};

export default BlockchainError;
