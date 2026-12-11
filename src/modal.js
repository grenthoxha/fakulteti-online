const ModalPortal = ({ children }) => {
  const dialogRef = useRef(null);
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return undefined;
    const previouslyFocused = document.activeElement;
    const focusableSelector = 'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
    const getFocusable = () => [...dialog.querySelectorAll(focusableSelector)].filter(element => !element.hidden && element.getAttribute('aria-hidden') !== 'true' && element.getClientRects().length > 0);
    const focusFrame = requestAnimationFrame(() => {
      const preferred = dialog.querySelector('[autofocus]') || getFocusable()[0] || dialog;
      preferred.focus({ preventScroll: true });
    });
    const handleKeyDown = event => {
      if (event.key === 'Escape') {
        event.preventDefault();
        dialog.click();
        return;
      }
      if (event.key !== 'Tab') return;
      const focusable = getFocusable();
      if (!focusable.length) {
        event.preventDefault();
        dialog.focus();
        return;
      }
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      cancelAnimationFrame(focusFrame);
      document.removeEventListener('keydown', handleKeyDown);
      if (previouslyFocused instanceof HTMLElement && previouslyFocused.isConnected) {
        requestAnimationFrame(() => previouslyFocused.focus({ preventScroll: true }));
      }
    };
  }, []);
  const portalChild = React.isValidElement(children) ? React.cloneElement(children, {
    ref: dialogRef,
    'data-unit-focus-managed': 'true',
    role: children.props.role || 'dialog',
    'aria-modal': children.props['aria-modal'] || 'true',
    'aria-label': children.props['aria-label'] || 'Dritare dialogu',
    tabIndex: children.props.tabIndex ?? -1
  }) : children;
  if (typeof ReactDOM !== 'undefined' && typeof ReactDOM.createPortal === 'function' && typeof document !== 'undefined' && document.body) {
    return ReactDOM.createPortal(portalChild, document.body);
  }
  return portalChild;
};
// Conversations and group contacts are stored only on this account's device.
