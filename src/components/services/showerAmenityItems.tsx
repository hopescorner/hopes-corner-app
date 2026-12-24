'use client';

export interface ShowerAmenityItem {
    key: string;
    label: string;
    imageSrc: string;
    limit: string;
}

export const SHOWER_AMENITY_ITEMS: ShowerAmenityItem[] = [
    { key: 'tshirt', label: 'T-Shirt', imageSrc: '/images/supplies/tshirt.webp', limit: 'Weekly (Mon)' },
    { key: 'jacket', label: 'Jacket', imageSrc: '/images/supplies/jacket.webp', limit: '15 Days' },
    { key: 'tent', label: 'Tent', imageSrc: '/images/supplies/tent.webp', limit: '30 Days' },
    { key: 'sleeping_bag', label: 'Sleeping Bag', imageSrc: '/images/supplies/sleeping-bag.webp', limit: '30 Days' },
    { key: 'backpack', label: 'Backpack', imageSrc: '/images/supplies/backpack.webp', limit: '30 Days' },
    { key: 'flipflops', label: 'Flip Flops', imageSrc: '/images/supplies/flip-flops.webp', limit: '30 Days' },
    { key: 'sweatpants', label: 'Sweatpants', imageSrc: '/images/supplies/sweatpants.webp', limit: '30 Days' },
];

const FLIP_FLOPS_ITEM = SHOWER_AMENITY_ITEMS.find((item) => item.key === 'flipflops');

export const SHOWER_AMENITY_BY_KEY: ReadonlyMap<string, ShowerAmenityItem> = new Map<string, ShowerAmenityItem>([
    ...SHOWER_AMENITY_ITEMS.map((item): [string, ShowerAmenityItem] => [item.key, item]),
    ...(FLIP_FLOPS_ITEM ? ([['flip_flops', FLIP_FLOPS_ITEM]] as [string, ShowerAmenityItem][]) : []),
]);
