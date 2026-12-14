package local.margen.control;

import android.app.Activity;
import android.content.res.ColorStateList;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.text.InputFilter;
import android.text.InputType;
import android.view.View;
import android.view.WindowManager;
import android.widget.Button;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.Proxy;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.json.JSONObject;

public final class ControlActivity extends Activity {
    private static final int GRAPHITE = 0xff202120, IVORY = 0xfff3e9d8, OCHRE = 0xffc5a679, MUTED = 0xffbfb6a8;
    private final Handler main = new Handler(Looper.getMainLooper());
    private final ExecutorService network = Executors.newSingleThreadExecutor();
    private final Runnable poll = () -> request(null);
    private LinearLayout pairing, remote;
    private TextView note, cardName, cardPosition;
    private EditText addressField, codeField;
    private Button connect, previous, next, visibility, media, quoteAudio, highlight;
    private String address, code, token;
    private String queuedAction;
    private int queuedRevision;
    private JSONObject state;
    private boolean foreground, pending, paired;
    private int generation;

    @Override public void onCreate(Bundle savedState) {
        super.onCreate(savedState);
        getWindow().setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE);
        ScrollView screen = new ScrollView(this);
        screen.setFillViewport(true);
        screen.setBackgroundColor(GRAPHITE);
        screen.setOnApplyWindowInsetsListener((view, insets) -> {
            view.setPadding(insets.getSystemWindowInsetLeft(), insets.getSystemWindowInsetTop(),
                insets.getSystemWindowInsetRight(), insets.getSystemWindowInsetBottom());
            return insets;
        });
        LinearLayout page = new LinearLayout(this);
        page.setOrientation(LinearLayout.VERTICAL);
        page.setPadding(dp(23), dp(24), dp(23), dp(24));
        screen.addView(page);
        TextView heading = text(34, IVORY);
        heading.setTypeface(Typeface.create("serif", Typeface.NORMAL));
        heading.setText("Margen");
        row(page, heading, 0);
        TextView subtitle = text(15, OCHRE);
        subtitle.setText("Control remoto");
        row(page, subtitle, 2);
        note = text(15, MUTED);
        note.setAccessibilityLiveRegion(View.ACCESSIBILITY_LIVE_REGION_POLITE);
        row(page, note, 16);

        pairing = column();
        row(page, pairing, 12);
        addressField = field(pairing, "Dirección del PC", "Escribe la dirección de Margen", InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_URI);
        addressField.setText(getPreferences(MODE_PRIVATE).getString("address", ""));
        codeField = field(pairing, "Código temporal", "6 dígitos", InputType.TYPE_CLASS_NUMBER);
        codeField.setFilters(new InputFilter[]{new InputFilter.LengthFilter(6)});
        connect = button("Conectar", true, this::pair);
        row(pairing, connect, 18);

        remote = column();
        row(page, remote, 15);
        cardPosition = text(15, OCHRE);
        row(remote, cardPosition, 0);
        cardName = text(25, IVORY);
        cardName.setTypeface(Typeface.create("serif", Typeface.NORMAL));
        row(remote, cardName, 3);
        LinearLayout navigation = new LinearLayout(this);
        row(remote, navigation, 18);
        previous = button("‹  Anterior", false, () -> request("previous"));
        next = button("Siguiente  ›", true, () -> request("next"));
        navigation.addView(previous, new LinearLayout.LayoutParams(0, dp(64), 1));
        LinearLayout.LayoutParams right = new LinearLayout.LayoutParams(0, dp(64), 1);
        right.setMarginStart(dp(8));
        navigation.addView(next, right);
        visibility = button("Ocultar tarjeta", false, () -> request("visibility"));
        media = button("Reproducir extracto", false, () -> request("audio"));
        quoteAudio = button("Reproducir audio de la cita", false, () -> request("quote-audio"));
        highlight = button("Resaltar frase", false, () -> request("highlight"));
        for (Button control : new Button[]{visibility, media, quoteAudio, highlight}) row(remote, control, 9);
        row(remote, button("Desconectar", false, () -> disconnect("Introduce la dirección y el código que muestra Margen.")), 20);
        pairing.setFocusableInTouchMode(true);
        pairing.requestFocus();
        setContentView(screen);
        disconnect("Introduce la dirección y el código que muestra Margen.");
    }

    private void pair() {
        String host = addressField.getText().toString().trim();
        String pin = codeField.getText().toString().trim();
        if (!localHost(host)) {
            addressField.requestFocus();
            note.setText("Escribe la dirección del PC tal como aparece en Margen.");
            return;
        }
        if (!pin.matches("[0-9]{6}")) {
            codeField.requestFocus();
            note.setText("Escribe el código de seis dígitos que aparece en Margen.");
            return;
        }
        address = host;
        code = pin;
        note.setText("Conectando con Margen…");
        request(null);
    }

    private static boolean localHost(String value) {
        if (!value.matches("[0-9]{1,3}(\\.[0-9]{1,3}){3}:[0-9]{1,5}")) return false;
        String[] parts = value.split("[.:]");
        int[] ip = new int[4];
        for (int i = 0; i < ip.length; i++) {
            ip[i] = Integer.parseInt(parts[i]);
            if (ip[i] > 255 || !parts[i].equals(Integer.toString(ip[i]))) return false;
        }
        int port = Integer.parseInt(parts[4]);
        return port > 0 && port <= 65535 && (ip[0] == 10 || (ip[0] == 192 && ip[1] == 168) ||
            (ip[0] == 172 && ip[1] >= 16 && ip[1] <= 31));
    }

    private void request(String action) {
        if (!foreground || address == null || (action != null && state == null)) return;
        if (pending) {
            if (action != null && queuedAction == null) {
                queuedAction = action;
                queuedRevision = state.optInt("revision");
                setControlsEnabled(false);
            }
            return;
        }
        main.removeCallbacks(poll);
        pending = true;
        connect.setEnabled(false);
        if (action != null) setControlsEnabled(false);
        final int attempt = generation;
        final String host = address, accessCode = code, accessToken = token;
        final boolean joining = !paired;
        final int revision = state == null ? 0 : state.optInt("revision");
        network.execute(() -> {
            HttpURLConnection connection = null;
            try {
                String path = joining ? "pair" : action == null ? "status" : action;
                connection = (HttpURLConnection) new URL("http://" + host + "/" + path).openConnection(Proxy.NO_PROXY);
                connection.setInstanceFollowRedirects(false);
                connection.setConnectTimeout(1800);
                connection.setReadTimeout(1800);
                connection.setRequestProperty(joining ? "X-Margen-Code" : "X-Margen-Token", joining ? accessCode : accessToken);
                if (joining || action != null) {
                    connection.setRequestMethod("POST");
                }
                if (action != null) {
                    connection.setRequestProperty("X-Margen-Revision", Integer.toString(revision));
                }
                int status = connection.getResponseCode();
                JSONObject data = status == 200 || status == 409 ? readStatus(connection, status) : null;
                main.post(() -> finish(attempt, status, data, action != null));
            } catch (Exception exception) {
                main.post(() -> finish(attempt, 0, null, action != null));
            } finally {
                if (connection != null) connection.disconnect();
            }
        });
    }

    private static JSONObject readStatus(HttpURLConnection connection, int status) throws Exception {
        try (InputStream input = status == 409 ? connection.getErrorStream() : connection.getInputStream()) {
            if (input == null) throw new IOException();
            ByteArrayOutputStream bytes = new ByteArrayOutputStream();
            byte[] buffer = new byte[512];
            for (int count; (count = input.read(buffer)) != -1;) {
                if (bytes.size() + count > 4096) throw new IOException();
                bytes.write(buffer, 0, count);
            }
            return new JSONObject(new String(bytes.toByteArray(), StandardCharsets.UTF_8));
        }
    }

    private void finish(int attempt, int status, JSONObject data, boolean command) {
        if (attempt != generation || isDestroyed()) return;
        pending = false;
        String queued = queuedAction;
        queuedAction = null;
        connect.setEnabled(true);
        if (status == 403 || status == 410) {
            disconnect(paired ? "El código cambió o terminó el modo grabación. Consulta el código en Margen." :
                "El código es incorrecto o caducó. Revisa los seis dígitos que muestra Margen.");
            return;
        }
        if (status == 429) {
            disconnect("Hubo varios intentos fallidos. Espera un minuto o activa un código nuevo en Margen.");
            return;
        }
        if (data != null) {
            if (!paired) {
                token = data.optString("token");
                if (!token.matches("[0-9a-f]{64}")) {
                    disconnect("Actualiza Margen en el PC y vuelve a activar el control remoto.");
                    return;
                }
                code = null;
                paired = true;
                getPreferences(MODE_PRIVATE).edit().putString("address", address).apply();
                codeField.setText("");
                View keyboard = getCurrentFocus();
                if (keyboard != null) getSystemService(android.view.inputmethod.InputMethodManager.class)
                    .hideSoftInputFromWindow(keyboard.getWindowToken(), 0);
                pairing.setVisibility(View.GONE);
                remote.setVisibility(View.VISIBLE);
                getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
            }
            state = data;
            note.setText(status == 409 ? "La tarjeta cambió. Vuelve a pulsar el control si corresponde." : "Conectado a Margen");
            showStatus();
            if (queued != null && queuedRevision == data.optInt("revision")) request(queued);
        } else if (!paired) {
            address = code = null;
            note.setText("No se pudo conectar. Comprueba la dirección, la red y que el control remoto esté activo en el PC.");
        } else {
            state = null;
            setControlsEnabled(false);
            note.setText(command ? "Se perdió la conexión. Comprueba en el PC si se aplicó el último toque." : "Reconectando con Margen…");
        }
        if (foreground && paired && !pending) main.postDelayed(poll, 1000);
    }

    private void showStatus() {
        int index = state.optInt("index"), total = state.optInt("total");
        String title = state.optString("title");
        String kind = state.optString("kind");
        boolean hidden = state.optBoolean("hidden"), hasAudio = state.optBoolean("hasAudio"), hasVideo = state.optBoolean("hasVideo");
        boolean playing = "playing".equals(state.optString("audio")) || "loading".equals(state.optString("audio"));
        boolean playingAudio = playing && "audio".equals(state.optString("playback"));
        String suffix = hasVideo ? "video" : "extracto";
        cardPosition.setText("Tarjeta " + (index + 1) + " de " + total);
        cardName.setText(title.isEmpty() ? kind : kind + " · " + title);
        previous.setEnabled(index > 0);
        next.setEnabled(index + 1 < total);
        visibility.setText(hidden ? "Mostrar tarjeta" : "Ocultar tarjeta");
        visibility.setEnabled(true);
        media.setVisibility(hasAudio || hasVideo ? View.VISIBLE : View.GONE);
        media.setText((playing && (hasVideo != playingAudio) ? "Pausar " : "Reproducir ") + suffix);
        media.setEnabled(!hidden);
        quoteAudio.setVisibility(hasAudio && hasVideo ? View.VISIBLE : View.GONE);
        quoteAudio.setText(playingAudio ? "Pausar audio de la cita" : "Reproducir audio de la cita");
        quoteAudio.setEnabled(!hidden);
        highlight.setVisibility(state.optBoolean("canHighlight") ? View.VISIBLE : View.GONE);
        String phrase = state.optString("focusPhrase");
        if (phrase.isEmpty()) highlight.setText(state.optBoolean("highlighted") ? "Quitar resaltado" : "Resaltar frase");
        else highlight.setText(state.optBoolean("highlighted") ? "Volver al verso" : "Ampliar · " + phrase);
        highlight.setEnabled(!hidden);
    }

    private void setControlsEnabled(boolean enabled) {
        for (Button control : new Button[]{previous, next, visibility, media, quoteAudio, highlight}) control.setEnabled(enabled);
    }

    private void disconnect(String message) {
        generation++;
        pending = paired = false;
        queuedAction = null;
        state = null;
        address = code = token = null;
        main.removeCallbacks(poll);
        getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        note.setText(message);
        remote.setVisibility(View.GONE);
        pairing.setVisibility(View.VISIBLE);
        connect.setEnabled(true);
    }

    @Override protected void onStart() {
        super.onStart();
        foreground = true;
        if (paired) request(null);
    }

    @Override protected void onStop() {
        foreground = false;
        queuedAction = null;
        main.removeCallbacks(poll);
        super.onStop();
    }

    @Override protected void onDestroy() {
        main.removeCallbacksAndMessages(null);
        network.shutdownNow();
        super.onDestroy();
    }

    private LinearLayout column() {
        LinearLayout view = new LinearLayout(this);
        view.setOrientation(LinearLayout.VERTICAL);
        return view;
    }

    private int dp(float value) { return Math.round(value * getResources().getDisplayMetrics().density); }

    private void row(LinearLayout parent, View view, int top) {
        LinearLayout.LayoutParams params = new LinearLayout.LayoutParams(-1, -2);
        params.topMargin = dp(top);
        parent.addView(view, params);
    }

    private TextView text(int size, int color) {
        TextView view = new TextView(this);
        view.setTextSize(size);
        view.setTextColor(color);
        return view;
    }

    private EditText field(LinearLayout parent, String name, String hint, int inputType) {
        TextView label = text(14, IVORY);
        label.setText(name);
        row(parent, label, 12);
        EditText view = new EditText(this);
        view.setId(View.generateViewId());
        label.setLabelFor(view.getId());
        view.setSingleLine();
        view.setInputType(inputType);
        view.setHint(hint);
        view.setTextColor(IVORY);
        view.setHintTextColor(MUTED);
        view.setBackgroundTintList(ColorStateList.valueOf(OCHRE));
        row(parent, view, 2);
        return view;
    }

    private Button button(String label, boolean primary, Runnable action) {
        Button view = new Button(this);
        GradientDrawable background = new GradientDrawable();
        background.setColor(primary ? OCHRE : 0xff303129);
        background.setStroke(dp(1), primary ? OCHRE : 0xff77705f);
        background.setCornerRadius(dp(8));
        view.setBackground(background);
        view.setTextColor(new ColorStateList(new int[][]{new int[]{-android.R.attr.state_enabled}, new int[]{}},
            new int[]{primary ? 0xff4c4032 : 0xff948c7f, primary ? GRAPHITE : IVORY}));
        view.setMinHeight(dp(56));
        view.setPadding(dp(8), dp(5), dp(8), dp(5));
        view.setAllCaps(false);
        view.setTextSize(16);
        view.setText(label);
        view.setOnClickListener(ignored -> action.run());
        return view;
    }
}
