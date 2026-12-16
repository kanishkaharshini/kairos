import { router } from 'expo-router';

import { Dropdown, MenuOption } from '@/components/Dropdown';

export const SCHEDULE_VIEWS = [
  { href: '/daily', label: 'Daily' },
  { href: '/weekly', label: 'Weekly' },
  { href: '/monthly', label: 'Monthly' },
  { href: '/yearly', label: 'Yearly' },
] as const;

export type ScheduleHref = (typeof SCHEDULE_VIEWS)[number]['href'];

export const isSchedulePath = (path: string) => SCHEDULE_VIEWS.some((v) => v.href === path);

/** The dropdown at the top of every schedule screen: Daily, Weekly, Monthly, Yearly. */
export function ScheduleSwitch({ current }: { current: ScheduleHref }) {
  const label = SCHEDULE_VIEWS.find((v) => v.href === current)!.label;
  return (
    <Dropdown label={label} accessibilityLabel="Schedule view" strong menuWidth={200}>
      {(close) =>
        SCHEDULE_VIEWS.map((v) => (
          <MenuOption
            key={v.href}
            label={v.label}
            selected={v.href === current}
            onPress={() => {
              close();
              // Swap views in place so Back doesn't step through every view you looked at.
              if (v.href !== current) router.replace(v.href);
            }}
          />
        ))
      }
    </Dropdown>
  );
}
