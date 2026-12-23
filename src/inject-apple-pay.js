// QA stub: makes sites believe Apple Pay is available so the button and its
// layout render. It cannot take payments.
(() => {
  class ApplePaySession {
    static canMakePayments() { return true; }
    static canMakePaymentsWithActiveCard() { return Promise.resolve(true); }
    static applePayCapabilities() {
      return Promise.resolve({ paymentCredentialStatus: 'paymentCredentialsAvailable' });
    }
    static supportsVersion() { return true; }
    static openPaymentSetup() { return Promise.resolve(true); }
    begin() {
      console.warn('[webkit-engine] Apple Pay is a visual stub: no payment sheet here.');
      setTimeout(() => this.oncancel && this.oncancel({}), 0);
    }
    abort() {}
    completeMerchantValidation() {}
    completePaymentMethodSelection() {}
    completeShippingContactSelection() {}
    completeShippingMethodSelection() {}
    completePayment() {}
  }
  Object.assign(ApplePaySession, { STATUS_SUCCESS: 0, STATUS_FAILURE: 1 });
  Object.defineProperty(window, 'ApplePaySession', { value: ApplePaySession, configurable: true, writable: true });

  // Outside Apple platforms WebKit cannot paint the native button, so draw a stand-in.
  if (CSS.supports('-webkit-appearance', '-apple-pay-button')) return;
  const style = document.createElement('style');
  style.textContent = `
    :where(apple-pay-button:not(:defined), .apple-pay-button) {
      display: inline-flex; align-items: center; justify-content: center;
      min-width: 140px; min-height: 40px; background: #000; color: #fff;
      border-radius: 4px; cursor: pointer; font: 500 18px -apple-system, Helvetica, Arial, sans-serif;
    }
    :where(apple-pay-button:not(:defined), .apple-pay-button)::after { content: 'Apple Pay'; }`;
  const add = () => document.documentElement && (document.head || document.documentElement).append(style);
  if (document.documentElement) add();
  else addEventListener('DOMContentLoaded', add, { once: true });
})();
