"use client";

import { useState, type ChangeEvent } from "react";
import { formatPhMobileAsYouType } from "@/lib/phone/ph-mobile";
import { Input, type InputProps } from "./Input";

export type PhoneInputProps = Omit<InputProps, "type" | "value" | "defaultValue" | "onChange"> & {
  defaultValue?: string | null;
  /** false: an account number, not a phone (bank, other): no spacing, the number keypad. */
  mobile?: boolean;
};

/**
 * T7 pattern D: a Philippine mobile number. Opens the phone keypad (with +),
 * spaces the number as you type ("0917 123 4567", "+63 917 123 4567") and
 * accepts any common format; the Server Action stores 09XXXXXXXXX. Spacing is
 * only applied while typing at the end, so editing in the middle doesn't
 * move the cursor.
 */
export function PhoneInput({ defaultValue, mobile = true, inputMode, ...props }: PhoneInputProps) {
  const [value, setValue] = useState(() => (mobile ? formatPhMobileAsYouType(defaultValue ?? "") : (defaultValue ?? "")));

  function onChange(event: ChangeEvent<HTMLInputElement>) {
    const { value: typed, selectionStart } = event.currentTarget;
    const atEnd = selectionStart === null || selectionStart >= typed.length;
    setValue(mobile && atEnd ? formatPhMobileAsYouType(typed) : typed);
  }

  return (
    <Input
      {...props}
      type="tel"
      inputMode={inputMode ?? (mobile ? "tel" : "numeric")}
      value={value}
      onChange={onChange}
      onBlur={(event) => {
        if (mobile) setValue(formatPhMobileAsYouType(event.currentTarget.value));
        props.onBlur?.(event);
      }}
    />
  );
}
