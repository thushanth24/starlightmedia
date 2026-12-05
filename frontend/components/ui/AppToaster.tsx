import React from 'react';
import { Toaster } from 'react-hot-toast';

const AppToaster: React.FC = () => {
  return (
    <Toaster
      position="top-right"
      toastOptions={{
        duration: 3600,
        style: {
          borderRadius: '20px',
          border: '1px solid rgba(15, 23, 42, 0.08)',
          background: 'linear-gradient(180deg, #fffdf8 0%, #ffffff 100%)',
          color: '#0f172a',
          boxShadow: '0 24px 60px rgba(15, 23, 42, 0.18)',
          padding: '14px 16px',
          maxWidth: '420px',
        },
        success: {
          iconTheme: {
            primary: '#0f9f6e',
            secondary: '#f4fff9',
          },
        },
        error: {
          iconTheme: {
            primary: '#d83b3b',
            secondary: '#fff5f5',
          },
        },
      }}
      containerStyle={{
        top: 20,
        right: 20,
      }}
    />
  );
};

export default AppToaster;
