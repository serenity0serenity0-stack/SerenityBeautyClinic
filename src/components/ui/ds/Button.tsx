import React from 'react'

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'ghost'
}

/** One button shape, three intents. */
export const Button: React.FC<ButtonProps> = ({ variant = 'secondary', className = '', children, ...rest }) => (
  <button className={`ds-btn ds-btn--${variant} ${className}`} {...rest}>
    {children}
  </button>
)
