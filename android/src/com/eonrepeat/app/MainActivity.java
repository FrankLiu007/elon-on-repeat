package com.eonrepeat.app;

import android.app.Activity;
import android.content.res.AssetManager;
import android.os.Bundle;
import android.os.Environment;
import android.util.Log;
import android.view.View;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import java.io.BufferedOutputStream;
import java.io.BufferedReader;
import java.io.File;
import java.io.FileInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.io.RandomAccessFile;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.util.Locale;

/**
 * 为什么自己起 HTTP 服务器，而不是 WebViewAssetLoader：
 *
 *   WebViewAssetLoader 走的是 shouldInterceptRequest。Android WebView 会对
 *   拦截返回的流**再应用一次 Range 偏移**（wry#1864 / Chromium 40739128），
 *   206 的 body 本身已经是从目标字节开始的切片，被跳过两次后：
 *     - 起点落在切片内部的 range 返回错位字节
 *     - 起点超出切片末尾的 range 直接 net::ERR_FAILED
 *   逐句循环每次都要 seek，正好每一条都命中这个 bug。
 *
 *   而真正的 http:// 请求走 Chromium 的原生媒体管线，Range 按标准实现，
 *   seek 快且正确；顺便页面和音频同源，前端 data.ts 一行都不用改。
 */
public class MainActivity extends Activity {

    private static final String TAG = "EonRepeat";

    /**
     * 固定本地端口。WebView 的 localStorage 是按 origin（协议 + 域名 + 端口）隔离的，
     * 用 ServerSocket(0) 每次随机分配端口，等于每次启动都换一个 origin：
     * 主题、收藏、进度全都会「记不住」。固定端口才能让这些数据跨启动保留。
     */
    private static final int LOCAL_PORT = 18742;

    private WebView web;
    private LocalServer server;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        web = new WebView(this);
        setContentView(web);

        WebSettings s = web.getSettings();
        // 这是本地打包的应用，不存在加载远程恶意页面的风险
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);          // localStorage：收藏 / 偏好都靠它
        s.setDatabaseEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false); // 逐句循环自动续播不能要求点一下
        s.setAllowFileAccess(false);           // 一切都走 HTTP，不需要 file://
        s.setAllowContentAccess(false);
        s.setCacheMode(WebSettings.LOAD_DEFAULT);

        // 所有页面都在本地 origin 内跳转，外部链接（YouTube）交给系统浏览器
        web.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView v, String url) {
                return !url.startsWith("http://127.0.0.1");
            }
        });

        // 深色状态栏，配合应用的 #0b0d10 背景，避免顶部一条白边
        getWindow().setStatusBarColor(0xFF0B0D10);
        web.setBackgroundColor(0xFF0B0D10);
        if (web.getRootView() != null) web.getRootView().setBackgroundColor(0xFF0B0D10);

        // 服务器要读文件，放后台线程起，起来之后再让 WebView 加载
        final File root = resolveDataRoot();
        server = new LocalServer(this, root);
        new Thread(new Runnable() {
            @Override
            public void run() {
                final int port = server.start(LOCAL_PORT);
                runOnUiThread(new Runnable() {
                    @Override
                    public void run() {
                        if (port <= 0) {
                            showError("本地服务启动失败");
                            return;
                        }
                        Log.i(TAG, "页面 origin: http://127.0.0.1:" + port);
                        web.setVisibility(View.VISIBLE);
                        web.loadUrl("http://127.0.0.1:" + port + "/index.html");
                    }
                });
            }
        }, "local-server-boot").start();
    }

    /**
     * 素材根目录。全量 2.2GB 打不进 APK（超过 2GiB 需要 ZIP64，Android
     * 的 libziparchive 不支持，安装器直接拒绝），所以外壳随 APK 走，
     * data/ 放在外部目录，用 adb push 写入。
     *
     * 依次尝试，取第一个含 data/index.json 的目录；都没有就返回 null，
     * 此时服务器只服务 APK 内 assets（能跑起来，但只有 demo 素材）。
     */
    private File resolveDataRoot() {
        File ext = getExternalFilesDir(null);
        File[] candidates = new File[] {
            ext == null ? null : new File(ext, "www"),
            new File(Environment.getExternalStorageDirectory(), "Download/elon-on-repeat"),
            ext,
        };
        for (File c : candidates) {
            if (c != null && new File(c, "data/index.json").isFile()) {
                Log.i(TAG, "数据目录: " + c.getAbsolutePath());
                return c;
            }
        }
        Log.w(TAG, "没找到外部 data 目录，只服务 APK 内置资源");
        return null;
    }

    private void showError(String msg) {
        android.widget.TextView tv = new android.widget.TextView(this);
        tv.setText(msg + "\n\n请把素材推到：\n" + describeTarget());
        tv.setTextColor(0xFFFFFFFF);
        tv.setPadding(64, 200, 64, 64);
        tv.setBackgroundColor(0xFF0B0D10);
        setContentView(tv);
    }

    private String describeTarget() {
        File ext = getExternalFilesDir(null);
        return ext == null ? "?" : new File(ext, "www").getAbsolutePath();
    }

    @Override
    public void onBackPressed() {
        if (web != null && web.canGoBack()) web.goBack();
        else super.onBackPressed();
    }

    @Override
    protected void onDestroy() {
        if (server != null) server.stop();
        if (web != null) {
            web.loadUrl("about:blank");
            web.destroy();
            web = null;
        }
        super.onDestroy();
    }

    // ------------------------------------------------------------------
    // 极简静态文件服务器
    //   /data/...    -> 外部素材目录（RandomAccessFile，支持任意位置 seek）
    //   其余          -> APK 内置 assets（体积小，整份读入内存）
    // ------------------------------------------------------------------

    static final class LocalServer {

        private final AssetManager assets;
        private final File root;
        private ServerSocket socket;
        private volatile boolean running;

        LocalServer(Activity a, File root) {
            this.assets = a.getAssets();
            this.root = root;
        }

        /** 优先绑定固定端口（保住 localStorage origin），被占用时才退回随机端口 */
        int start(int preferredPort) {
            try {
                InetAddress loopback = InetAddress.getByName("127.0.0.1");
                try {
                    // 设 SO_REUSEADDR：快速重启时上一轮的 TIME_WAIT 连接不会挡住重绑
                    ServerSocket ss = new ServerSocket();
                    ss.setReuseAddress(true);
                    ss.bind(new InetSocketAddress(loopback, preferredPort), 8);
                    socket = ss;
                } catch (IOException e) {
                    Log.w(TAG, "固定端口 " + preferredPort + " 不可用，退回随机端口", e);
                    socket = new ServerSocket(0, 8, loopback);
                }
                running = true;
                final ServerSocket ss = socket;
                Thread t = new Thread(new Runnable() {
                    @Override
                    public void run() {
                        while (running) {
                            try {
                                final Socket c = ss.accept();
                                new Thread(new Runnable() {
                                    @Override
                                    public void run() {
                                        handle(c);
                                    }
                                }, "http-conn").start();
                            } catch (IOException e) {
                                if (running) Log.w(TAG, "accept: " + e);
                            }
                        }
                    }
                }, "http-accept");
                t.setDaemon(true);
                t.start();
                Log.i(TAG, "监听 127.0.0.1:" + socket.getLocalPort());
                return socket.getLocalPort();
            } catch (IOException e) {
                Log.e(TAG, "起服务失败", e);
                return -1;
            }
        }

        void stop() {
            running = false;
            try { if (socket != null) socket.close(); } catch (IOException ignored) { }
        }

        private void handle(Socket c) {
            try {
                c.setSoTimeout(30000);
                BufferedReader in = new BufferedReader(
                        new InputStreamReader(c.getInputStream(), "UTF-8"));
                String line = in.readLine();
                if (line == null) return;

                String[] parts = line.split(" ");
                if (parts.length < 2) return;
                String method = parts[0];
                String path = parts[1];
                int q = path.indexOf('?');
                if (q >= 0) path = path.substring(0, q);

                // 读完请求头，取出 Range 和 If-None-Match
                String range = null;
                String ifNoneMatch = null;
                String h;
                while ((h = in.readLine()) != null && h.length() > 0) {
                    int colon = h.indexOf(':');
                    if (colon > 0) {
                        String key = h.substring(0, colon).trim();
                        String val = h.substring(colon + 1).trim();
                        if (key.equalsIgnoreCase("range")) range = val;
                        else if (key.equalsIgnoreCase("if-none-match")) ifNoneMatch = val;
                    }
                }

                // Service Worker 关闭：sw.js 的 fetch 监听会自己切 Range 并往
                // Cache Storage 里塞整份音频，和这里的 HTTP 缓存重复且更慢。
                if (path.equals("/sw.js")) {
                    writeError(c.getOutputStream(), 404, "Not Found");
                    return;
                }
                if (path.equals("/") || path.length() == 0) path = "/index.html";

                if (path.startsWith("/data/") && root != null) {
                    serveFile(c, new File(root, path.substring(1)), path, range,
                            "GET".equals(method), ifNoneMatch);
                } else {
                    serveAsset(c, path.substring(1), range, "GET".equals(method));
                }
            } catch (Exception e) {
                Log.w(TAG, "handle: " + e);
            } finally {
                try { c.close(); } catch (IOException ignored) { }
            }
        }

        /** 外部目录里的文件：用 RandomAccessFile 直接跳到 start，不读中间的字节 */
        private void serveFile(Socket c, File f, String path, String range, boolean isGet,
                               String ifNoneMatch) throws IOException {
            OutputStream out = new BufferedOutputStream(c.getOutputStream(), 64 * 1024);
            if (!f.isFile()) {
                writeError(out, 404, "Not Found");
                return;
            }
            long len = f.length();
            // ETag 用「长度 + 修改时间」拼，文件一改立刻失效，不用算哈希。
            // 素材是只读的，这个缓存命中率高，seek 时能省掉大量重复读。
            String etag = "\"" + len + "-" + f.lastModified() + "\"";
            if (etag.equals(ifNoneMatch)) {
                String head = "HTTP/1.1 304 Not Modified\r\n"
                        + "ETag: " + etag + "\r\n"
                        + "Accept-Ranges: bytes\r\n"
                        + "Connection: close\r\n\r\n";
                out.write(head.getBytes("UTF-8"));
                out.flush();
                return;
            }
            long[] r = parseRange(range, len);
            if (r == null) {
                writeError(out, 416, "Range Not Satisfiable");
                return;
            }
            long start = r[0], end = r[1];
            long n = (start == 0 && end == len - 1) ? len : end - start + 1;
            boolean partial = range != null;

            StringBuilder head = new StringBuilder();
            head.append("HTTP/1.1 ").append(partial ? "206 Partial Content" : "200 OK").append("\r\n");
            head.append("Content-Type: ").append(mime(path)).append("\r\n");
            head.append("Accept-Ranges: bytes\r\n");
            head.append("ETag: ").append(etag).append("\r\n");
            head.append("Content-Length: ").append(n).append("\r\n");
            if (partial) {
                head.append("Content-Range: bytes ").append(start).append('-')
                    .append(end).append('/').append(len).append("\r\n");
            }
            // 素材按「长度+修改时间」做 ETag 校验，这里不再让 WebView 猜缓存策略
            head.append("Cache-Control: public, max-age=0, must-revalidate\r\n");
            head.append("Connection: close\r\n\r\n");
            out.write(head.toString().getBytes("UTF-8"));

            if (isGet) {
                RandomAccessFile raf = new RandomAccessFile(f, "r");
                try {
                    raf.seek(start);
                    byte[] buf = new byte[64 * 1024];
                    long left = n;
                    while (left > 0) {
                        int want = (int) Math.min(buf.length, left);
                        int got = raf.read(buf, 0, want);
                        if (got <= 0) break;
                        out.write(buf, 0, got);
                        left -= got;
                    }
                } finally {
                    raf.close();
                }
            }
            out.flush();
        }

        /** APK 内资源：外壳都很小，整份读进内存最简单；也支持 Range 切片 */
        private void serveAsset(Socket c, String name, String range, boolean isGet)
                throws IOException {
            OutputStream out = new BufferedOutputStream(c.getOutputStream(), 32 * 1024);
            byte[] data;
            try {
                InputStream is = assets.open(name);
                java.io.ByteArrayOutputStream bos = new java.io.ByteArrayOutputStream();
                byte[] buf = new byte[32 * 1024];
                int got;
                while ((got = is.read(buf)) > 0) bos.write(buf, 0, got);
                is.close();
                data = bos.toByteArray();
            } catch (IOException e) {
                writeError(out, 404, "Not Found");
                return;
            }

            // 首页注入原生壳标记。必须在这里做：pwa.ts 的 registerSW 在模块
            // 初始化时就跑，onPageFinished 才注入已经来不及了。
            // 这个标记只用来跳过 Service Worker 注册（APK 里没有 sw.js）。
            if ("index.html".equals(name)) {
                String html = new String(data, "UTF-8");
                int headIdx = html.indexOf("<head>");
                if (headIdx >= 0) {
                    int at = headIdx + "<head>".length();
                    html = html.substring(0, at)
                            + "<script>window.__EON_NATIVE=true</script>"
                            + html.substring(at);
                    data = html.getBytes("UTF-8");
                }
            }

            long len = data.length;
            long[] r = parseRange(range, len);
            if (r == null) {
                writeError(out, 416, "Range Not Satisfiable");
                return;
            }
            long start = r[0], end = r[1];
            long n = end - start + 1;
            boolean partial = range != null;

            StringBuilder head = new StringBuilder();
            head.append("HTTP/1.1 ").append(partial ? "206 Partial Content" : "200 OK").append("\r\n");
            head.append("Content-Type: ").append(mime(name)).append("\r\n");
            head.append("Accept-Ranges: bytes\r\n");
            head.append("Content-Length: ").append(n).append("\r\n");
            if (partial) {
                head.append("Content-Range: bytes ").append(start).append('-')
                    .append(end).append('/').append(len).append("\r\n");
            }
            head.append("Connection: close\r\n\r\n");
            out.write(head.toString().getBytes("UTF-8"));
            if (isGet) out.write(data, (int) start, (int) n);
            out.flush();
        }

        /**
         * 解析 Range。只处理单段：
         *   bytes=a-b / bytes=a- / bytes=-n
         * 返回闭区间 [start, end]；无法满足返回 null（调用方回 416）。
         * range 为 null 时返回整份。
         */
        private static long[] parseRange(String header, long len) {
            if (header == null) return new long[] { 0, Math.max(0, len - 1) };
            if (len <= 0) return null;
            String v = header.trim();
            if (!v.toLowerCase(Locale.US).startsWith("bytes=")) return new long[] { 0, len - 1 };
            v = v.substring(6);
            int comma = v.indexOf(',');
            if (comma >= 0) v = v.substring(0, comma); // 多段只取第一段

            int dash = v.indexOf('-');
            if (dash < 0) return null;
            String a = v.substring(0, dash).trim();
            String b = v.substring(dash + 1).trim();
            try {
                if (a.isEmpty()) {
                    // bytes=-n：最后 n 字节
                    long n = Long.parseLong(b);
                    if (n <= 0) return null;
                    long start = Math.max(0, len - n);
                    return new long[] { start, len - 1 };
                }
                long start = Long.parseLong(a);
                long end = b.isEmpty() ? len - 1 : Math.min(Long.parseLong(b), len - 1);
                if (start >= len || start > end) return null;
                return new long[] { start, end };
            } catch (NumberFormatException e) {
                return null;
            }
        }

        private static void writeError(OutputStream out, int code, String msg) throws IOException {
            byte[] body = msg.getBytes("UTF-8");
            String head = "HTTP/1.1 " + code + " " + msg + "\r\n"
                    + "Content-Type: text/plain\r\n"
                    + "Content-Length: " + body.length + "\r\n"
                    + "Connection: close\r\n\r\n";
            out.write(head.getBytes("UTF-8"));
            out.write(body);
            out.flush();
        }

        private static String mime(String path) {
            String p = path.toLowerCase(Locale.US);
            if (p.endsWith(".html")) return "text/html; charset=utf-8";
            if (p.endsWith(".js")) return "application/javascript; charset=utf-8";
            if (p.endsWith(".css")) return "text/css; charset=utf-8";
            if (p.endsWith(".json")) return "application/json; charset=utf-8";
            if (p.endsWith(".webmanifest")) return "application/manifest+json";
            if (p.endsWith(".opus") || p.endsWith(".ogg")) return "audio/ogg";
            if (p.endsWith(".mp3")) return "audio/mpeg";
            if (p.endsWith(".m4a")) return "audio/mp4";
            if (p.endsWith(".png")) return "image/png";
            if (p.endsWith(".jpg") || p.endsWith(".jpeg")) return "image/jpeg";
            if (p.endsWith(".svg")) return "image/svg+xml";
            if (p.endsWith(".woff2")) return "font/woff2";
            if (p.endsWith(".txt")) return "text/plain; charset=utf-8";
            return "application/octet-stream";
        }
    }
}
