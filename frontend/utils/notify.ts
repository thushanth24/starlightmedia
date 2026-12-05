import { toast } from 'react-hot-toast';

export const notifySuccess = (message: string) =>
  toast.success(message, {
    style: {
      border: '1px solid rgba(16, 185, 129, 0.18)',
      background: 'linear-gradient(180deg, #f4fff8 0%, #ffffff 100%)',
    },
  });

export const notifyError = (message: string) =>
  toast.error(message, {
    style: {
      border: '1px solid rgba(220, 38, 38, 0.14)',
      background: 'linear-gradient(180deg, #fff5f5 0%, #ffffff 100%)',
    },
  });

export const notifyInfo = (message: string) =>
  toast(message, {
    icon: 'i',
    style: {
      border: '1px solid rgba(59, 130, 246, 0.14)',
      background: 'linear-gradient(180deg, #f3f8ff 0%, #ffffff 100%)',
    },
  });
