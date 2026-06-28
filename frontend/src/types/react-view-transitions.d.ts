import * as React from 'react';

declare module 'react' {
  export interface ViewTransitionProps {
    children?: React.ReactNode;
    name?: string;
    key?: string | number;
    default?: 'auto' | 'none' | string | Record<string, string>;
    enter?: 'auto' | 'none' | string | Record<string, string>;
    exit?: 'auto' | 'none' | string | Record<string, string>;
    update?: 'auto' | 'none' | string | Record<string, string>;
    share?: 'auto' | 'none' | string | Record<string, string>;
  }

  export const ViewTransition: React.ComponentType<ViewTransitionProps>;

  export function addTransitionType(type: string): void;
}
