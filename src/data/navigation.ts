export interface NavItem {
    label: string;
    href: string;
}

export const navItems: NavItem[] = [
    { label: 'Work', href: '/work/' },
    { label: 'About', href: '/about/' },
    { label: 'Principles', href: '/principles/' },
    { label: 'Recommendations', href: '/recommendations/' },
    { label: 'Contact', href: '/contact/' },
];
