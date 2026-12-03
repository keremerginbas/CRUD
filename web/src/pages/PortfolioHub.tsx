import { Stack, Tabs, Title } from '@mantine/core';
import { go } from '../router';
import { Buyers } from './Buyers';
import { Market } from './Market';
import { Portfolio } from './Portfolio';

// Portföy bölümü: ofis ilanları, potansiyel alıcılar ve pazar ilanları (#/portfoy, #/portfoy/alicilar, #/portfoy/pazar)
const TABS = [['ilanlar', 'İlanlar'], ['alicilar', 'Alıcılar'], ['pazar', 'Pazar']] as const;

export function PortfolioHub({ tab }: { tab?: string }) {
  const current = TABS.some(([v]) => v === tab) ? tab! : 'ilanlar';
  return (
    <Stack gap="lg">
      <Title order={2}>Portföy</Title>
      <Tabs value={current} onChange={(v) => go(v === 'ilanlar' ? 'portfoy' : `portfoy/${v}`)} keepMounted={false}>
        <Tabs.List>{TABS.map(([v, label]) => <Tabs.Tab key={v} value={v}>{label}</Tabs.Tab>)}</Tabs.List>
        <Tabs.Panel value="ilanlar" pt="md"><Portfolio /></Tabs.Panel>
        <Tabs.Panel value="alicilar" pt="md"><Buyers /></Tabs.Panel>
        <Tabs.Panel value="pazar" pt="md"><Market /></Tabs.Panel>
      </Tabs>
    </Stack>
  );
}
