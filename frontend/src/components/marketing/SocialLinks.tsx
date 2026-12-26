// frontend/src/components/marketing/SocialLinks.tsx
//
// حسابات شام ستورز الرسمية في تذييل الموقع. الروابط من content/social.json،
// وهي نفسها `sameAs` في البيانات المنظَّمة (functions/_platformSeo.js).

import React from 'react';
import { IoLogoFacebook, IoLogoInstagram, IoLogoWhatsapp } from 'react-icons/io5';
import { FaThreads } from 'react-icons/fa6';
import social from '@/content/social.json';

const ICONS: Record<string, React.ReactNode> = {
  facebook: <IoLogoFacebook aria-hidden />,
  instagram: <IoLogoInstagram aria-hidden />,
  threads: <FaThreads aria-hidden />,
  whatsapp: <IoLogoWhatsapp aria-hidden />
};

const links = [...social.profiles, { id: 'whatsapp', name: 'واتساب', href: social.whatsapp.href }];

const SocialLinks: React.FC = () => (
  <ul className="ss-social">
    {links.map((l) => (
      <li key={l.id}>
        <a href={l.href} target="_blank" rel="noopener" aria-label={`شام ستورز على ${l.name}`} title={l.name}>
          {ICONS[l.id]}
        </a>
      </li>
    ))}
  </ul>
);

export default SocialLinks;
