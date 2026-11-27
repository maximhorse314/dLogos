// components/admin/manage/fields/types.ts
//
// FieldDef union — schema-style descriptors for the small set of input
// kinds the manage-suite forms need. Pair with `RenderField` from
// `./renderField.tsx` to render a list of fields generically.

export type FieldDef =
  | {
      kind: 'textarea';
      key: string;
      label: string;
      hint?: string;
      placeholder?: string;
      minHeight?: number;
      maxHeight?: number;
      className?: string;
    }
  | {
      kind: 'select';
      key: string;
      label: string;
      hint?: string;
      options: { value: string; label: string }[];
    }
  | {
      kind: 'url';
      key: string;
      label: string;
      hint?: string;
    }
  | {
      kind: 'chips';
      key: string;
      label: string;
      hint?: string;
      max?: number;
      suggestions?: string[];
    }
  | {
      kind: 'text';
      key: string;
      label: string;
      hint?: string;
      placeholder?: string;
    };
