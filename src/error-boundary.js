class AppErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false };
  }
  static getDerivedStateFromError() {
    return { hasError: true };
  }
  componentDidCatch(error, info) {
    console.error('Fakulteti Online UI error:', error, info);
  }
  render() {
    if (!this.state.hasError) return this.props.children;
    return /*#__PURE__*/React.createElement("main", {
      className: "min-h-[100svh] p-6 flex items-center justify-center bg-slate-50 dark:bg-slate-950"
    }, /*#__PURE__*/React.createElement("section", {
      role: "alert",
      className: "w-full max-w-md rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 text-center shadow-xl"
    }, /*#__PURE__*/React.createElement("div", {
      className: "w-12 h-12 mx-auto rounded-2xl bg-brand-600 text-white flex items-center justify-center font-black"
    }, "M"), /*#__PURE__*/React.createElement("h1", {
      className: "text-lg font-black text-slate-900 dark:text-white mt-4"
    }, "Fakulteti Online nuk u hap siç duhet"), /*#__PURE__*/React.createElement("p", {
      className: "text-sm text-slate-600 dark:text-slate-300 mt-2"
    }, "Të dhënat e tua mbeten në këtë pajisje. Rifreskoje aplikacionin dhe provo përsëri."), /*#__PURE__*/React.createElement("button", {
      type: "button",
      onClick: () => window.location.reload(),
      className: "mt-5 min-h-11 px-5 rounded-xl bg-brand-600 text-white text-sm font-bold"
    }, "Rifresko aplikacionin")));
  }
}
