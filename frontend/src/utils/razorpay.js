const RAZORPAY_SDK_URL = 'https://checkout.razorpay.com/v1/checkout.js';

export const loadRazorpaySdk = () =>
    new Promise((resolve) => {
        if (window.Razorpay) {
            resolve(true);
            return;
        }

        const existingScript = document.querySelector(`script[src="${RAZORPAY_SDK_URL}"]`);
        if (existingScript) {
            existingScript.addEventListener('load', () => resolve(true));
            existingScript.addEventListener('error', () => resolve(false));
            return;
        }

        const script = document.createElement('script');
        script.src = RAZORPAY_SDK_URL;
        script.async = true;
        script.onload = () => resolve(true);
        script.onerror = () => resolve(false);
        document.body.appendChild(script);
    });

export const openRazorpayCheckout = (options) =>
    new Promise((resolve, reject) => {
        if (!window.Razorpay) {
            reject(new Error('Razorpay SDK is not loaded.'));
            return;
        }

        const razorpay = new window.Razorpay({
            ...options,
            handler: (response) => resolve(response),
            modal: {
                ondismiss: () => reject(new Error('Payment was cancelled.')),
            },
        });

        razorpay.on('payment.failed', (error) => {
            const failureMessage =
                error?.error?.description ||
                error?.error?.reason ||
                'Payment failed. Please try again.';
            reject(new Error(failureMessage));
        });

        razorpay.open();
    }
);
