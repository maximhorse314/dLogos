import { useState, useRef, useEffect } from "react";
import { Input } from "@/components/ui/input";
import { cn } from "@/utils/utils";

interface OtpInputProps {
  length?: number;
  onComplete: (otp: string) => void;
  disabled?: boolean;
  inputClassName?: string;
  /** The "Enter the 6-digit code" line under the boxes; off where the page already says it. */
  showHint?: boolean;
}

export function OtpInput({
  length = 6,
  onComplete,
  disabled = false,
  inputClassName,
  showHint = true,
}: OtpInputProps) {
  const [otpValues, setOtpValues] = useState<string[]>(Array(length).fill(""));
  const inputRefs = useRef<(HTMLInputElement | null)[]>([]);

  useEffect(() => {
    // Initialize refs array
    inputRefs.current = inputRefs.current.slice(0, length);
    // Focus first input on mount
    if (!disabled && inputRefs.current[0]) {
      inputRefs.current[0].focus();
    }
  }, [length, disabled]);

  /** Several digits at once (a paste, or the phone filling in the emailed code): one per box from `index`. */
  const fillFrom = (index: number, digits: string) => {
    const newOtpValues = [...otpValues];
    for (let i = 0; i < digits.length && index + i < length; i++) newOtpValues[index + i] = digits[i];
    setOtpValues(newOtpValues);
    inputRefs.current[Math.min(index + digits.length, length - 1)]?.focus();
    if (newOtpValues.every((v) => v)) onComplete(newOtpValues.join(""));
  };

  const handleChange = (index: number, value: string) => {
    // Only allow digits
    if (!/^\d*$/.test(value)) return;
    // More than one new digit is the phone filling in the code (one more is a keystroke over a filled box).
    if (index === 0 && value.length > 2) {
      fillFrom(0, value.slice(-length));
      return;
    }

    const newOtpValues = [...otpValues];
    // Take only the last character if someone pastes a multi-digit number
    newOtpValues[index] = value.slice(-1);
    setOtpValues(newOtpValues);

    // Move focus to next input if there's a value
    if (value && index < length - 1) {
      inputRefs.current[index + 1]?.focus();
    }

    // Check if all inputs are filled
    const otpFilled = newOtpValues.every(v => v) && newOtpValues.join("").length === length;
    if (otpFilled) {
      onComplete(newOtpValues.join(""));
    }
  };

  const handleKeyDown = (index: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Backspace") {
      if (!otpValues[index] && index > 0) {
        // Move to previous input on backspace if current is empty
        const newOtpValues = [...otpValues];
        newOtpValues[index - 1] = "";
        setOtpValues(newOtpValues);
        inputRefs.current[index - 1]?.focus();
      } else if (otpValues[index]) {
        // Clear current input
        const newOtpValues = [...otpValues];
        newOtpValues[index] = "";
        setOtpValues(newOtpValues);
      }
    } else if (e.key === "ArrowLeft" && index > 0) {
      inputRefs.current[index - 1]?.focus();
    } else if (e.key === "ArrowRight" && index < length - 1) {
      inputRefs.current[index + 1]?.focus();
    }
  };

  const handlePaste = (e: React.ClipboardEvent) => {
    e.preventDefault();

    if (disabled) return;

    const pastedData = e.clipboardData.getData("text");
    const pastedOtp = pastedData.replace(/[^0-9]/g, "").slice(0, length);

    if (pastedOtp) {
      const newOtpValues = [...otpValues];

      for (let i = 0; i < length; i++) {
        newOtpValues[i] = i < pastedOtp.length ? pastedOtp[i] : "";
      }

      setOtpValues(newOtpValues);

      // Focus appropriate input after paste
      const focusIndex = Math.min(pastedOtp.length, length - 1);
      inputRefs.current[focusIndex]?.focus();

      // If paste completes the OTP, trigger completion
      if (pastedOtp.length >= length) {
        onComplete(pastedOtp.slice(0, length));
      }
    }
  };

  return (
    <>
      <div className="flex gap-2 justify-between">
        {Array.from({ length }).map((_, index) => (
          <Input
            key={index}
            type="text"
            inputMode="numeric"
            // The first box takes a whole code, so the phone's suggested code (autocomplete) fills every box.
            maxLength={index === 0 ? length : 1}
            autoComplete={index === 0 ? "one-time-code" : "off"}
            className={cn("w-10 h-12 text-center text-lg font-semibold", inputClassName)}
            value={otpValues[index]}
            onChange={(e) => handleChange(index, e.target.value)}
            onKeyDown={(e) => handleKeyDown(index, e)}
            onPaste={handlePaste}
            ref={(el) => {
              inputRefs.current[index] = el;
            }}
            disabled={disabled}
            aria-label={`Digit ${index + 1}`}
          />
        ))}
      </div>
      {showHint && (
        <p className="text-xs text-muted-foreground pt-1">
          Enter the 6-digit code sent to your email
        </p>
      )}
    </>
  );
} 
