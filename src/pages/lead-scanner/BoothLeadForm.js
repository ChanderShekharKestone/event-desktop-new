import { useState } from 'react';
import axios from 'axios';
import { Alert, Box, Button, Snackbar, TextField, ToggleButton, ToggleButtonGroup, Typography } from '@mui/material';
import { apiPath } from '../../apiPath';

const RATINGS = [
  { value: 'hot', label: 'Hot', color: '#dc2626' },
  { value: 'warm', label: 'Warm', color: '#ea580c' },
  { value: 'cold', label: 'Cold', color: '#2563eb' },
];

/**
 * Optional rating + note for the lead just scanned at a booth. Rating saves on tap
 * (tap again to clear); the note has its own Save. Remount with a new `key` per scan.
 */
const BoothLeadForm = ({ base, attendeeId, initialRating, initialNote }) => {
  const [rating, setRating] = useState(initialRating || null);
  const [note, setNote] = useState(initialNote || '');
  const [savedNote, setSavedNote] = useState(initialNote || '');
  const [status, setStatus] = useState({ saving: false, error: '' });
  // Toast so staff know the tap was saved: { severity, message, key }
  const [toast, setToast] = useState(null);

  const save = async (body, successMessage) => {
    setStatus({ saving: true, error: '' });
    try {
      const res = await axios.post(apiPath + base + '/rate', { attendeeId, ...body });
      setStatus({ saving: false, error: '' });
      setToast({ severity: 'success', message: successMessage, key: Date.now() });
      return res.data.data;
    } catch (err) {
      const error = err.response?.data?.message || 'Could not save. Try again.';
      setStatus({ saving: false, error });
      setToast({ severity: 'error', message: error, key: Date.now() });
      return null;
    }
  };

  const handleRating = async (_, value) => {
    const previous = rating;
    setRating(value); // value is null when the selected rating is tapped again
    const label = RATINGS.find((r) => r.value === value)?.label;
    const message = label ? `Rating saved: ${label}` : 'Rating cleared';
    if (!(await save({ rating: value }, message))) setRating(previous);
  };

  const handleNote = async () => {
    const saved = await save({ note }, note.trim() ? 'Note saved' : 'Note cleared');
    if (saved) setSavedNote(saved.note);
  };

  return (
    <Box sx={{ mt: 2 }}>
      <Typography sx={{ fontSize: 13, fontWeight: 600, color: '#6b7280', mb: 1 }}>
        Rate this lead (optional)
      </Typography>
      <ToggleButtonGroup exclusive fullWidth value={rating} onChange={handleRating} disabled={status.saving}>
        {RATINGS.map((r) => (
          <ToggleButton
            key={r.value}
            value={r.value}
            sx={{
              py: 1.5,
              fontWeight: 700,
              fontSize: 15,
              '&.Mui-selected, &.Mui-selected:hover': { bgcolor: r.color, color: '#fff' },
            }}
          >
            {r.label}
          </ToggleButton>
        ))}
      </ToggleButtonGroup>

      <Box sx={{ display: 'flex', gap: 1, mt: 1.5 }}>
        <TextField
          size="small"
          fullWidth
          placeholder="Note (e.g. wants a demo)"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          slotProps={{ htmlInput: { maxLength: 1000 } }}
        />
        <Button
          variant="outlined"
          onClick={handleNote}
          disabled={status.saving || note.trim() === savedNote}
        >
          Save
        </Button>
      </Box>
      {status.error && (
        <Typography sx={{ fontSize: 13, color: '#dc2626', mt: 1 }}>{status.error}</Typography>
      )}

      <Snackbar
        key={toast?.key}
        open={Boolean(toast)}
        autoHideDuration={2500}
        onClose={(_, reason) => reason !== 'clickaway' && setToast(null)}
        anchorOrigin={{ vertical: 'top', horizontal: 'center' }}
      >
        {toast ? (
          <Alert severity={toast.severity} variant="filled" onClose={() => setToast(null)} sx={{ width: '100%', fontWeight: 600 }}>
            {toast.message}
          </Alert>
        ) : undefined}
      </Snackbar>
    </Box>
  );
};

export default BoothLeadForm;
