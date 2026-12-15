// frontend/src/components/effects/snow/SnowToggle.tsx
//
// «إيقاف الثلج» في التذييل: حركةٌ مستمرّة يجب أن يملك الزائر إيقافها.
// في التذييل لا عائمةً — زوايا المتجر محجوزة للسلّة وواتساب.

import React from 'react';
import { IoSnowOutline } from 'react-icons/io5';
import { useSaveData } from '@/utils/saveData';
import { setSnowOff, snowAvailable, useSnowOff } from './preference';

const SnowToggle: React.FC<{ english?: boolean; style?: React.CSSProperties }> = ({ english, style }) => {
  const off = useSnowOff();
  const saveData = useSaveData();
  if (saveData || !snowAvailable()) return null;
  const ar = off ? 'تشغيل الثلج' : 'إيقاف الثلج';
  const en = off ? 'Let it snow' : 'Stop the snow';
  return (
    <button
      type="button"
      onClick={() => setSnowOff(!off)}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 6,
        padding: 0,
        border: 'none',
        background: 'none',
        color: 'inherit',
        font: 'inherit',
        cursor: 'pointer',
        ...style
      }}
    >
      <IoSnowOutline aria-hidden="true" /> {english ? en : ar}
    </button>
  );
};

export default SnowToggle;
