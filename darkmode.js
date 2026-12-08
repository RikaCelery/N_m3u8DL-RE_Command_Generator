for (const button of document.querySelectorAll('.theme-toggle')) {
    button.setAttribute('aria-pressed', String(document.body.classList.contains('dark')));
    button.addEventListener('click', () => {
        const dark = document.body.classList.toggle('dark');
        button.setAttribute('aria-pressed', String(dark));
    });
}
