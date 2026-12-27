import React from 'react';

const Card = ({ children, className = '', hoverable = false, glow = false }) => {
  return (
    <div
      className={`
        glass-panel rounded-md p-6 overflow-hidden relative
        ${hoverable ? 'glass-panel-hover cursor-pointer' : ''}
        ${glow ? 'glow-indigo border-indigo-500/10' : ''}
        ${className}
      `}
    >
      {children}
    </div>
  );
};

export default Card;
