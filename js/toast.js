/**
 * Toast Notification System
 * Modern toast notifications instead of alert() calls
 */

class ToastManager {
    constructor() {
        this.container = document.getElementById('toastContainer');
        this.toasts = [];
    }

    /**
     * Show a toast notification
     * @param {string} message - The message to display
     * @param {string} type - success, error, warning, info
     * @param {string} title - Optional title
     * @param {number} duration - Duration in ms (default 4000)
     */
    show(message, type = 'info', title = null, duration = 4000) {
        const toast = document.createElement('div');
        toast.className = `toast ${type}`;

        const icons = {
            success: '✅',
            error: '❌',
            warning: '⚠️',
            info: 'ℹ️'
        };

        const titles = {
            success: title || 'Success',
            error: title || 'Error',
            warning: title || 'Warning',
            info: title || 'Info'
        };

        toast.innerHTML = `
            <div class="toast-icon">${icons[type]}</div>
            <div class="toast-content">
                <div class="toast-title">${titles[type]}</div>
                <div class="toast-message">${message}</div>
            </div>
            <button class="toast-close" onclick="toastManager.close(this.parentElement)">×</button>
        `;

        this.container.appendChild(toast);
        this.toasts.push(toast);

        // Auto close
        if (duration > 0) {
            setTimeout(() => this.close(toast), duration);
        }

        return toast;
    }

    /**
     * Show success toast
     */
    success(message, title = null) {
        return this.show(message, 'success', title);
    }

    /**
     * Show error toast
     */
    error(message, title = null) {
        return this.show(message, 'error', title);
    }

    /**
     * Show warning toast
     */
    warning(message, title = null) {
        return this.show(message, 'warning', title);
    }

    /**
     * Show info toast
     */
    info(message, title = null) {
        return this.show(message, 'info', title);
    }

    /**
     * Close a specific toast
     */
    close(toast) {
        if (!toast) return;

        toast.style.animation = 'slideOut 0.3s cubic-bezier(0.4, 0, 0.2, 1)';
        setTimeout(() => {
            if (toast.parentElement) {
                toast.parentElement.removeChild(toast);
            }
            const index = this.toasts.indexOf(toast);
            if (index > -1) {
                this.toasts.splice(index, 1);
            }
        }, 300);
    }

    /**
     * Close all toasts
     */
    closeAll() {
        this.toasts.forEach(toast => this.close(toast));
    }
}

// Add slideOut animation
const style = document.createElement('style');
style.textContent = `
    @keyframes slideOut {
        from {
            transform: translateX(0);
            opacity: 1;
        }
        to {
            transform: translateX(100%);
            opacity: 0;
        }
    }
`;
document.head.appendChild(style);

// Global toast manager instance
const toastManager = new ToastManager();
