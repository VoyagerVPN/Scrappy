import React from 'react';

type BadgeVariant = 'default' | 'secondary' | 'outline' | 'destructive' | 'success';

interface BadgeProps {
  children: React.ReactNode;
  variant?: BadgeVariant;
  className?: string;
}

const variantStyles: Record<BadgeVariant, string> = {
  default: 'ui-badge-default',
  secondary: 'ui-badge-secondary',
  outline: 'ui-badge-outline',
  destructive: 'ui-badge-destructive',
  success: 'ui-badge-success',
};

export const Badge: React.FC<BadgeProps> = ({
  children,
  variant = 'default',
  className = '',
}) => {
  return (
    <span className={`ui-badge ${variantStyles[variant]} ${className}`}>
      {children}
    </span>
  );
};

export default Badge;
