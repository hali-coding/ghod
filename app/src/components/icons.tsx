import type { CSSProperties } from 'react';

const PATHS = {
  pull: 'M4 5.5v5M4 5.5a1.75 1.75 0 1 0 0-3.5 1.75 1.75 0 0 0 0 3.5Zm0 8.5a1.75 1.75 0 1 0 0-3.5A1.75 1.75 0 0 0 4 14Zm8 0a1.75 1.75 0 1 0 0-3.5 1.75 1.75 0 0 0 0 3.5Zm0-3.5V6a2 2 0 0 0-2-2H8m1.75-2L7.75 4l2 2',
  issue: 'M8 14A6 6 0 1 0 8 2a6 6 0 0 0 0 12Zm0-5a1 1 0 1 0 0-2 1 1 0 0 0 0 2Z',
  finding: 'M8 2 3 4v3.5C3 10.6 5 13 8 14c3-1 5-3.4 5-6.500V4L8 2Zm0 3.500V8.500M8 10.750v.1',
  star: 'm8 2.200 1.800 3.700 4 .6-2.900 2.800.7 4L8 11.400l-3.600 1.900.7-4L2.200 6.500l4-.6L8 2.200Z',
  refresh: 'M13.500 8A5.500 5.500 0 1 1 11.700 3.900M13.500 2v3h-3',
  key: 'M9.700 6.300 14 2M12 4l1.500 1.500M6.500 13a3.500 3.500 0 1 0 0-7 3.500 3.500 0 0 0 0 7Z',
  hide: 'M2 2l12 12M6.500 6.600a2 2 0 0 0 2.900 2.800M4.200 4.300C2.700 5.300 1.700 6.900 1.300 8c.9 2.300 3.500 4.500 6.700 4.500 1.200 0 2.300-.3 3.300-.8M7 3.600l1-.1c3.200 0 5.800 2.200 6.700 4.500-.3.700-.8 1.500-1.400 2.200',
  sun: 'M8 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6ZM8 1.500v1M8 13.500v1M1.500 8h1M13.500 8h1M3.400 3.400l.7.7M11.900 11.900l.7.7M3.400 12.600l.7-.7M11.900 4.100l.7-.7',
  moon: 'M13.500 9.500A5.800 5.800 0 0 1 6.500 2.500a5.800 5.800 0 1 0 7 7Z',
  auto: 'M2 3.500h12v8H2zM6 14h4M8 11.500V14',
  settings:
    'M2 4.5h6M12 4.5h2M10 6.5a2 2 0 1 0 0-4 2 2 0 0 0 0 4ZM2 11.5h2M8 11.5h6M6 13.5a2 2 0 1 0 0-4 2 2 0 0 0 0 4Z',
  chevron: 'm4.500 6.500 3.500 3.500 3.500-3.500',
  switch:
    'M2.500 5.500h10.500M10.500 3l2.500 2.500L10.500 8M13.500 10.500H3M5.500 8 3 10.500 5.500 13',
  running: 'M14 8a6 6 0 1 1-6-6M8 9.5a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3Z',
  external: 'M9.500 2.500h4v4M13.500 2.500 7.500 8.500M11.500 9.500v3.500h-9v-9H6',
} as const;

export type IconName = keyof typeof PATHS;

export const Icon = ({
  name,
  filled,
  style,
}: {
  name: IconName;
  filled?: boolean;
  style?: CSSProperties;
}) => (
  <svg
    className="icon"
    style={style}
    viewBox="0 0 16 16"
    fill={filled ? 'currentColor' : 'none'}
    stroke="currentColor"
    strokeWidth="1.4"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <path d={PATHS[name]} />
  </svg>
);
