import React, { useCallback, useEffect, useMemo, useState } from 'react';
import './EmailInbox.css';

import API_URL from '../../../config/api';

/*
|--------------------------------------------------------------------------
| MAILBOX CONFIGURATION
|--------------------------------------------------------------------------
|
| These are the two actual Greens Shuttle mailboxes.
|
*/

const MAILBOXES = {
  info: {
    key: 'info',
    email: 'info@greensshuttle.co.za',
    label: 'Info',
  },

  bookings: {
    key: 'bookings',
    email: 'bookings@greensshuttle.co.za',
    label: 'Bookings',
  },
};

const EmailInbox = () => {
  const [emails, setEmails] = useState([]);

  const [selectedEmail, setSelectedEmail] = useState(null);
  const [replyEmail, setReplyEmail] = useState(null);

  const [replyMessage, setReplyMessage] = useState('');
  const [sendingReply, setSendingReply] = useState(false);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('all');

  const [openingAttachment, setOpeningAttachment] = useState(null);

  /*
  |--------------------------------------------------------------------------
  | AUTHENTICATION
  |--------------------------------------------------------------------------
  */

  const getToken = () => {
    return localStorage.getItem('adminToken');
  };

  const getAuthHeaders = () => {
    const token = getToken();

    return {
      Authorization: token ? `Bearer ${token}` : '',
      'Content-Type': 'application/json',
    };
  };

  /*
  |--------------------------------------------------------------------------
  | LOGIN REDIRECT
  |--------------------------------------------------------------------------
  */

  const handleUnauthorized = () => {
    localStorage.removeItem('adminToken');
    localStorage.removeItem('adminUser');

    window.location.href = '/login';
  };

  /*
  |--------------------------------------------------------------------------
  | NORMALIZE EMAIL
  |--------------------------------------------------------------------------
  */

  const normalizeEmail = (email, requestedMailbox) => {
    /*
     * Always trust the mailbox requested from the API call.
     *
     * This prevents an IMAP UID such as "265" from causing
     * duplicate IDs between info and bookings.
     */

    const mailbox = requestedMailbox === 'bookings' ? 'bookings' : 'info';

    const originalId = email?.id ?? email?.uid ?? `${mailbox}-${Date.now()}-${Math.random()}`;

    return {
      ...email,

      id: `${mailbox}-${originalId}`,

      originalId: String(originalId),

      uid: email?.uid ?? originalId,

      mailbox,

      mailboxEmail: MAILBOXES[mailbox].email,

      status: email?.status === 'read' || email?.status === 'unread' ? email.status : 'unread',

      attachments: Array.isArray(email?.attachments) ? email.attachments : [],
    };
  };

  /*
  |--------------------------------------------------------------------------
  | LOAD ONE MAILBOX
  |--------------------------------------------------------------------------
  */

  const loadMailbox = useCallback(async (mailbox) => {
    const token = getToken();

    if (!token) {
      handleUnauthorized();

      throw new Error('Authentication required. Please sign in again.');
    }

    /*
     * Only allow the two supported mailboxes.
     */

    if (!MAILBOXES[mailbox]) {
      throw new Error(`Invalid mailbox: ${mailbox}`);
    }

    const endpoint = `${API_URL}/api/emails/inbox?mailbox=${encodeURIComponent(mailbox)}`;

    console.log(`Loading ${mailbox} mailbox:`, endpoint);

    const response = await fetch(endpoint, {
      method: 'GET',
      headers: getAuthHeaders(),
      cache: 'no-store',
    });

    /*
     * AUTH ERROR
     */

    if (response.status === 401) {
      handleUnauthorized();

      throw new Error('Your session has expired. Please sign in again.');
    }

    /*
     * BACKEND ERROR
     */

    if (!response.ok) {
      let message = `Unable to load ${mailbox} inbox.`;

      try {
        const data = await response.json();

        message = data?.message || data?.error || message;
      } catch {
        // Ignore invalid JSON.
      }

      throw new Error(message);
    }

    /*
     * READ RESPONSE
     */

    const data = await response.json();

    console.log(`${mailbox} mailbox response:`, data);

    if (!data || !Array.isArray(data.emails)) {
      return [];
    }

    /*
     * Normalize every email using the mailbox we requested.
     */

    return data.emails.map((email) => normalizeEmail(email, mailbox));
  }, []);

  /*
  |--------------------------------------------------------------------------
  | LOAD BOTH MAILBOXES
  |--------------------------------------------------------------------------
  */

  const loadInbox = useCallback(async () => {
    try {
      setLoading(true);
      setError('');

      /*
       * IMPORTANT:
       *
       * These are intentionally two separate requests.
       *
       * 1. info@greensshuttle.co.za
       * 2. bookings@greensshuttle.co.za
       */

      const [infoResult, bookingsResult] = await Promise.allSettled([
        loadMailbox('info'),
        loadMailbox('bookings'),
      ]);

      let infoEmails = [];
      let bookingsEmails = [];

      /*
       * INFO MAILBOX
       */

      if (infoResult.status === 'fulfilled') {
        infoEmails = infoResult.value;
      } else {
        console.error('Info mailbox error:', infoResult.reason);
      }

      /*
       * BOOKINGS MAILBOX
       */

      if (bookingsResult.status === 'fulfilled') {
        bookingsEmails = bookingsResult.value;
      } else {
        console.error('Bookings mailbox error:', bookingsResult.reason);
      }

      /*
       * Combine both mailboxes.
       */

      const combinedEmails = [...infoEmails, ...bookingsEmails].sort(
        (a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime()
      );

      setEmails(combinedEmails);

      /*
       * Only show an error if BOTH mailboxes failed.
       */

      if (infoResult.status === 'rejected' && bookingsResult.status === 'rejected') {
        const infoError = infoResult.reason?.message || 'Info mailbox failed.';

        const bookingsError = bookingsResult.reason?.message || 'Bookings mailbox failed.';

        setError(`Unable to load email inboxes. Info: ${infoError} Bookings: ${bookingsError}`);

        return;
      }

      /*
       * If only one mailbox failed, keep the working mailbox visible.
       */

      if (infoResult.status === 'rejected') {
        setError(`Info mailbox could not be loaded. Bookings emails are still available.`);
      }

      if (bookingsResult.status === 'rejected') {
        setError(`Bookings mailbox could not be loaded. Info emails are still available.`);
      }
    } catch (err) {
      console.error('Inbox loading error:', err);

      setError(err?.message || 'Unable to load inbox emails.');
    } finally {
      setLoading(false);
    }
  }, [loadMailbox]);

  /*
  |--------------------------------------------------------------------------
  | INITIAL LOAD
  |--------------------------------------------------------------------------
  */

  useEffect(() => {
    loadInbox();
  }, [loadInbox]);

  /*
  |--------------------------------------------------------------------------
  | FILTER EMAILS
  |--------------------------------------------------------------------------
  */

  const filteredEmails = useMemo(() => {
    const searchText = search.trim().toLowerCase();

    return emails.filter((email) => {
      const matchesSearch =
        !searchText ||
        email.name?.toLowerCase().includes(searchText) ||
        email.email?.toLowerCase().includes(searchText) ||
        email.subject?.toLowerCase().includes(searchText) ||
        email.message?.toLowerCase().includes(searchText);

      let matchesFilter = true;

      if (filter === 'unread') {
        matchesFilter = email.status === 'unread';
      }

      if (filter === 'read') {
        matchesFilter = email.status === 'read';
      }

      if (filter === 'attachments') {
        matchesFilter = email.attachments.length > 0;
      }

      if (filter === 'info') {
        matchesFilter = email.mailbox === 'info';
      }

      if (filter === 'bookings') {
        matchesFilter = email.mailbox === 'bookings';
      }

      return matchesSearch && matchesFilter;
    });
  }, [emails, search, filter]);

  /*
  |--------------------------------------------------------------------------
  | STATISTICS
  |--------------------------------------------------------------------------
  */

  const unreadCount = emails.filter((email) => email.status === 'unread').length;

  const attachmentCount = emails.filter((email) => email.attachments.length > 0).length;

  const infoCount = emails.filter((email) => email.mailbox === 'info').length;

  const bookingsCount = emails.filter((email) => email.mailbox === 'bookings').length;

  /*
  |--------------------------------------------------------------------------
  | DATE FORMAT
  |--------------------------------------------------------------------------
  */

  const formatDate = (date) => {
    if (!date) return '-';

    const parsedDate = new Date(date);

    if (Number.isNaN(parsedDate.getTime())) {
      return '-';
    }

    return parsedDate.toLocaleDateString('en-ZA', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    });
  };

  const formatDateTime = (date) => {
    if (!date) return '-';

    const parsedDate = new Date(date);

    if (Number.isNaN(parsedDate.getTime())) {
      return '-';
    }

    return parsedDate.toLocaleString('en-ZA', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  };

  /*
  |--------------------------------------------------------------------------
  | OPEN EMAIL
  |--------------------------------------------------------------------------
  */

  const openEmail = (email) => {
    setError('');
    setSuccess('');

    setSelectedEmail({
      ...email,
      status: 'read',
    });

    if (email.status === 'unread') {
      setEmails((currentEmails) =>
        currentEmails.map((item) =>
          item.id === email.id
            ? {
                ...item,
                status: 'read',
              }
            : item
        )
      );
    }
  };

  /*
  |--------------------------------------------------------------------------
  | CLOSE EMAIL
  |--------------------------------------------------------------------------
  */

  const closeEmail = () => {
    setSelectedEmail(null);
  };

  /*
  |--------------------------------------------------------------------------
  | GET RECIPIENT
  |--------------------------------------------------------------------------
  */

  const getRecipientEmail = (email) => {
    if (!email) return '';

    return String(email.email || email.senderEmail || email.from || email.sender || '').trim();
  };

  /*
  |--------------------------------------------------------------------------
  | GET MAILBOX ADDRESS
  |--------------------------------------------------------------------------
  */

  const getMailboxAddress = (mailbox) => {
    return MAILBOXES[mailbox]?.email || MAILBOXES.info.email;
  };

  /*
  |--------------------------------------------------------------------------
  | OPEN ATTACHMENT
  |--------------------------------------------------------------------------
  */

  const openAttachment = async (email, attachment, index) => {
    if (!email || !attachment) {
      return;
    }

    const token = getToken();

    if (!token) {
      handleUnauthorized();
      return;
    }

    if (!attachment.viewUrl) {
      setError('This attachment cannot be opened because no attachment URL was provided.');

      return;
    }

    const attachmentKey = attachment.id || `${email.mailbox}-${email.originalId}-${index}`;

    try {
      setOpeningAttachment(attachmentKey);

      setError('');

      const attachmentUrl = attachment.viewUrl.startsWith('http')
        ? attachment.viewUrl
        : `${API_URL}${attachment.viewUrl}`;

      const response = await fetch(attachmentUrl, {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${token}`,
        },
        cache: 'no-store',
      });

      if (response.status === 401) {
        handleUnauthorized();
        return;
      }

      if (!response.ok) {
        let message = 'Unable to open attachment.';

        try {
          const data = await response.json();

          message = data?.message || data?.error || message;
        } catch {
          // Ignore invalid JSON.
        }

        throw new Error(message);
      }

      const blob = await response.blob();

      const objectUrl = window.URL.createObjectURL(blob);

      const newWindow = window.open(objectUrl, '_blank', 'noopener,noreferrer');

      if (!newWindow) {
        const link = document.createElement('a');

        link.href = objectUrl;
        link.target = '_blank';
        link.rel = 'noreferrer';

        document.body.appendChild(link);

        link.click();
        link.remove();
      }

      setTimeout(() => {
        window.URL.revokeObjectURL(objectUrl);
      }, 60000);
    } catch (err) {
      console.error('Attachment error:', err);

      setError(err?.message || 'Unable to open attachment.');
    } finally {
      setOpeningAttachment(null);
    }
  };

  /*
  |--------------------------------------------------------------------------
  | OPEN REPLY
  |--------------------------------------------------------------------------
  */

  const openReply = (email) => {
    setError('');
    setSuccess('');

    const recipient = getRecipientEmail(email);

    if (!recipient) {
      setError('This customer email does not contain a valid email address.');

      return;
    }

    setReplyEmail({
      ...email,
      email: recipient,
    });

    setReplyMessage('');
    setSelectedEmail(null);
  };

  /*
  |--------------------------------------------------------------------------
  | CLOSE REPLY
  |--------------------------------------------------------------------------
  */

  const closeReply = () => {
    if (sendingReply) return;

    setReplyEmail(null);
    setReplyMessage('');
  };

  /*
  |--------------------------------------------------------------------------
  | SEND REPLY
  |--------------------------------------------------------------------------
  */

  const sendReply = async (event) => {
    event.preventDefault();

    if (!replyEmail) {
      return;
    }

    const recipient = getRecipientEmail(replyEmail);

    if (!recipient) {
      setError('Recipient email is required.');

      return;
    }

    if (!replyMessage.trim()) {
      setError('Please enter a message before sending.');

      return;
    }

    const token = getToken();

    if (!token) {
      handleUnauthorized();
      return;
    }

    try {
      setSendingReply(true);
      setError('');
      setSuccess('');

      const subject = `Re: ${replyEmail.subject || 'Your email'}`;

      /*
       * IMPORTANT:
       *
       * Reply from the mailbox where the
       * customer originally contacted us.
       */

      const from =
        replyEmail.mailbox === 'bookings' ? MAILBOXES.bookings.email : MAILBOXES.info.email;

      const response = await fetch(`${API_URL}/api/emails/send`, {
        method: 'POST',
        headers: getAuthHeaders(),

        body: JSON.stringify({
          email: recipient,
          subject,
          message: replyMessage.trim(),
          from,
          mailbox: replyEmail.mailbox,
        }),
      });

      if (response.status === 401) {
        handleUnauthorized();
        return;
      }

      let data = {};

      try {
        data = await response.json();
      } catch {
        data = {};
      }

      if (!response.ok) {
        throw new Error(data?.message || data?.error || 'Unable to send reply.');
      }

      setReplyEmail(null);
      setReplyMessage('');

      setSuccess(`Reply sent successfully from ${from}.`);

      setTimeout(() => {
        setSuccess('');
      }, 4000);
    } catch (err) {
      console.error('Reply error:', err);

      setError(err?.message || 'Unable to send reply.');
    } finally {
      setSendingReply(false);
    }
  };

  /*
  |--------------------------------------------------------------------------
  | LOADING
  |--------------------------------------------------------------------------
  */

  if (loading) {
    return (
      <div className="email-inbox-loading">
        <div className="email-inbox-spinner"></div>

        <p>Loading info and bookings emails...</p>
      </div>
    );
  }

  /*
  |--------------------------------------------------------------------------
  | PAGE
  |--------------------------------------------------------------------------
  */

  return (
    <main className="email-inbox-page">
      {/* HEADER */}

      <section className="email-inbox-header">
        <div className="email-inbox-header-content">
          <span className="email-inbox-eyebrow">EMAILS</span>

          <h1>Inbox</h1>

          <p>Manage customer emails and enquiries received by Greens Shuttle.</p>
        </div>

        <button
          type="button"
          className="email-inbox-refresh"
          onClick={loadInbox}
          disabled={loading}
        >
          ↻ Refresh
        </button>
      </section>

      {/* SUCCESS */}

      {success && (
        <div className="email-inbox-success">
          <div className="email-inbox-success-icon">✓</div>

          <p>{success}</p>

          <button type="button" onClick={() => setSuccess('')} aria-label="Close success message">
            ×
          </button>
        </div>
      )}

      {/* ERROR */}

      {error && (
        <div className="email-inbox-error">
          <div className="email-inbox-error-icon">!</div>

          <p>{error}</p>

          <button type="button" onClick={() => setError('')} aria-label="Close error message">
            ×
          </button>
        </div>
      )}

      {/* STATISTICS */}

      <section className="email-inbox-stats">
        <div className="email-inbox-stat-card email-inbox-stat-total">
          <div className="email-inbox-stat-icon">✉</div>

          <div className="email-inbox-stat-content">
            <span>Total Emails</span>
            <strong>{emails.length}</strong>
          </div>
        </div>

        <div className="email-inbox-stat-card email-inbox-stat-unread">
          <div className="email-inbox-stat-icon">●</div>

          <div className="email-inbox-stat-content">
            <span>Unread</span>
            <strong>{unreadCount}</strong>
          </div>
        </div>

        <div className="email-inbox-stat-card email-inbox-stat-attachments">
          <div className="email-inbox-stat-icon">📎</div>

          <div className="email-inbox-stat-content">
            <span>With Attachments</span>
            <strong>{attachmentCount}</strong>
          </div>
        </div>

        <div className="email-inbox-stat-card">
          <div className="email-inbox-stat-icon">ℹ</div>

          <div className="email-inbox-stat-content">
            <span>Info</span>
            <strong>{infoCount}</strong>
          </div>
        </div>

        <div className="email-inbox-stat-card">
          <div className="email-inbox-stat-icon">📅</div>

          <div className="email-inbox-stat-content">
            <span>Bookings</span>
            <strong>{bookingsCount}</strong>
          </div>
        </div>
      </section>

      {/* INBOX PANEL */}

      <section className="email-inbox-panel">
        <div className="email-inbox-panel-header">
          <div className="email-inbox-panel-heading">
            <span className="email-inbox-panel-eyebrow">CUSTOMER MESSAGES</span>

            <h2>Inbox</h2>
          </div>

          <span className="email-inbox-count">
            <strong>{filteredEmails.length}</strong>

            <span>
              email
              {filteredEmails.length === 1 ? '' : 's'}
            </span>
          </span>
        </div>

        {/* TOOLBAR */}

        <div className="email-inbox-toolbar">
          <div className="email-inbox-search">
            <span>⌕</span>

            <input
              type="text"
              placeholder="Search emails..."
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />

            {search && (
              <button type="button" onClick={() => setSearch('')} aria-label="Clear search">
                ×
              </button>
            )}
          </div>

          <div className="email-inbox-filters">
            {[
              ['all', 'All'],
              ['unread', 'Unread'],
              ['read', 'Read'],
              ['attachments', 'Attachments'],
              ['info', 'Info'],
              ['bookings', 'Bookings'],
            ].map(([value, label]) => (
              <button
                key={value}
                type="button"
                className={filter === value ? 'active' : ''}
                onClick={() => setFilter(value)}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {/* EMAIL LIST */}

        {filteredEmails.length === 0 ? (
          <div className="email-inbox-empty">
            <div className="email-inbox-empty-icon">✉</div>

            <h3>No emails found</h3>

            <p>
              {emails.length === 0
                ? 'Customer emails will appear here when they are received.'
                : 'Try changing your search or filter.'}
            </p>
          </div>
        ) : (
          <div className="email-inbox-list">
            {filteredEmails.map((email) => (
              <button
                type="button"
                key={email.id}
                className={`email-inbox-item ${email.status === 'unread' ? 'unread' : ''}`}
                onClick={() => openEmail(email)}
              >
                <div className="email-inbox-avatar">
                  {(email.name || email.email || 'G').charAt(0).toUpperCase()}
                </div>

                <div className="email-inbox-item-content">
                  <div className="email-inbox-item-top">
                    <strong>{email.name || email.email || 'Unknown Sender'}</strong>

                    <span>{formatDate(email.createdAt)}</span>
                  </div>

                  <div className="email-inbox-item-subject">{email.subject || 'No subject'}</div>

                  <div className="email-inbox-item-preview">
                    {email.message || 'No message preview available.'}
                  </div>

                  <div className="email-inbox-item-meta">
                    <span>{email.email || '-'}</span>

                    <span>{email.mailbox === 'bookings' ? 'BOOKINGS' : 'INFO'}</span>

                    {email.attachments.length > 0 && (
                      <span className="email-inbox-attachment-count">
                        📎 {email.attachments.length}
                      </span>
                    )}
                  </div>
                </div>

                <div className="email-inbox-item-status">
                  {email.status === 'unread' && <span className="email-inbox-unread-dot"></span>}

                  <span className="email-inbox-arrow">›</span>
                </div>
              </button>
            ))}
          </div>
        )}
      </section>

      {/* CUSTOMER EMAIL MODAL */}

      {selectedEmail && (
        <div className="email-inbox-modal-overlay" onClick={closeEmail}>
          <div className="email-inbox-modal" onClick={(event) => event.stopPropagation()}>
            <div className="email-inbox-modal-header">
              <div>
                <span className="email-inbox-panel-eyebrow">CUSTOMER EMAIL</span>

                <h2>{selectedEmail.subject || 'No Subject'}</h2>
              </div>

              <button
                type="button"
                className="email-inbox-close"
                onClick={closeEmail}
                aria-label="Close email"
              >
                ×
              </button>
            </div>

            {/* SENDER */}

            <div className="email-inbox-sender">
              <div className="email-inbox-avatar large">
                {(selectedEmail.name || selectedEmail.email || 'G').charAt(0).toUpperCase()}
              </div>

              <div>
                <strong>{selectedEmail.name || 'Unknown Sender'}</strong>

                <a href={`mailto:${selectedEmail.email || ''}`}>{selectedEmail.email || '-'}</a>

                <span>{formatDateTime(selectedEmail.createdAt)}</span>

                <span>Mailbox: {selectedEmail.mailbox === 'bookings' ? 'Bookings' : 'Info'}</span>

                <span>To: {getMailboxAddress(selectedEmail.mailbox)}</span>
              </div>
            </div>

            {/* MESSAGE */}

            <div className="email-inbox-message">
              <span className="email-inbox-panel-eyebrow">MESSAGE</span>

              <div className="email-inbox-message-body">
                {selectedEmail.message || 'No message provided.'}
              </div>
            </div>

            {/* ATTACHMENTS */}

            <div className="email-inbox-attachments">
              <span className="email-inbox-panel-eyebrow">ATTACHMENTS</span>

              {selectedEmail.attachments.length > 0 ? (
                <div className="email-inbox-attachment-list">
                  {selectedEmail.attachments.map((attachment, index) => {
                    const attachmentKey =
                      attachment.id ||
                      `${selectedEmail.mailbox}-${selectedEmail.originalId}-${index}`;

                    const isOpening = openingAttachment === attachmentKey;

                    return (
                      <button
                        type="button"
                        key={attachmentKey}
                        className="email-inbox-attachment"
                        onClick={() => openAttachment(selectedEmail, attachment, index)}
                        disabled={isOpening}
                      >
                        <span className="email-inbox-file-icon">{isOpening ? '⏳' : '📎'}</span>

                        <span>
                          {isOpening
                            ? 'Opening...'
                            : attachment.name || attachment.filename || 'Attachment'}
                        </span>
                      </button>
                    );
                  })}
                </div>
              ) : (
                <p className="email-inbox-no-attachments">No attachments were included.</p>
              )}
            </div>

            {/* ACTIONS */}

            <div className="email-inbox-modal-actions">
              <button
                type="button"
                className="email-inbox-reply"
                onClick={() => openReply(selectedEmail)}
              >
                Reply to Customer
              </button>

              <button type="button" className="email-inbox-secondary" onClick={closeEmail}>
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* REPLY MODAL */}

      {replyEmail && (
        <div className="email-reply-overlay" onClick={closeReply}>
          <div className="email-reply-modal" onClick={(event) => event.stopPropagation()}>
            <div className="email-reply-header">
              <div className="email-reply-heading">
                <span className="email-reply-eyebrow">REPLY</span>

                <h2>Reply to Customer</h2>
              </div>

              <button
                type="button"
                className="email-reply-close"
                onClick={closeReply}
                disabled={sendingReply}
                aria-label="Close reply"
              >
                ×
              </button>
            </div>

            <form className="email-reply-form" onSubmit={sendReply}>
              {/* TO */}

              <div className="email-reply-field">
                <label htmlFor="reply-to">To</label>

                <div className="email-reply-input">
                  <input
                    id="reply-to"
                    type="email"
                    value={getRecipientEmail(replyEmail)}
                    readOnly
                  />
                </div>
              </div>

              {/* FROM */}

              <div className="email-reply-field">
                <label htmlFor="reply-from">From</label>

                <div className="email-reply-input">
                  <input
                    id="reply-from"
                    type="email"
                    value={getMailboxAddress(replyEmail.mailbox)}
                    readOnly
                  />
                </div>
              </div>

              {/* SUBJECT */}

              <div className="email-reply-field">
                <label htmlFor="reply-subject">Subject</label>

                <div className="email-reply-input">
                  <input
                    id="reply-subject"
                    type="text"
                    value={`Re: ${replyEmail.subject || 'Your email'}`}
                    readOnly
                  />
                </div>
              </div>

              {/* MESSAGE */}

              <div className="email-reply-field">
                <label htmlFor="reply-message">Message</label>

                <textarea
                  id="reply-message"
                  value={replyMessage}
                  onChange={(event) => setReplyMessage(event.target.value)}
                  placeholder="Write your reply to the customer..."
                  rows={8}
                  autoFocus
                  disabled={sendingReply}
                />
              </div>

              {/* ACTIONS */}

              <div className="email-reply-actions">
                <button
                  type="button"
                  className="email-reply-cancel"
                  onClick={closeReply}
                  disabled={sendingReply}
                >
                  Cancel
                </button>

                <button
                  type="submit"
                  className="email-reply-send"
                  disabled={sendingReply || !replyMessage.trim() || !getRecipientEmail(replyEmail)}
                >
                  {sendingReply ? 'Sending...' : 'Send Reply'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </main>
  );
};

export default EmailInbox;
