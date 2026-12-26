import React from 'react';
import { tint } from '@/utils/dashColors';
import type { ConnectionState } from '@/hooks/useLiveDrivers';
import { CONNECTION } from './connection';

const ConnectionBadge: React.FC<{ state: ConnectionState }> = ({ state }) => {
  const { label, color } = CONNECTION[state];
  return (
    <span className="ss-conn" style={{ background: tint(color, '20'), color }}>
      <i style={{ background: color }} />
      {label}
    </span>
  );
};

export default ConnectionBadge;
