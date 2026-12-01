package com.appstent.preview

import android.content.Context
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Rect
import android.graphics.drawable.BitmapDrawable
import android.graphics.drawable.LayerDrawable
import android.view.Gravity
import android.os.Handler
import android.os.Looper
import android.view.PixelCopy
import android.view.SurfaceView
import android.view.TextureView
import android.view.View
import android.view.ViewGroup
import android.widget.FrameLayout
import com.facebook.react.ReactPackage
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.bridge.ReadableMap
import com.facebook.react.bridge.UiThreadUtil.isOnUiThread
import com.facebook.react.bridge.UiThreadUtil.runOnUiThread
import com.facebook.react.uimanager.ViewManager
import org.json.JSONObject

class PreviewBridgePackage : ReactPackage {
    internal val surfaces = mutableMapOf<String, PreviewSurfaceView>()
    @Volatile private var runtime: ReactApplicationContext? = null

    override fun createNativeModules(context: ReactApplicationContext): List<NativeModule> {
        runtime = context
        return listOf(PreviewBridgeModule(context, this))
    }

    override fun createViewManagers(context: ReactApplicationContext): List<ViewManager<*, *>> = emptyList()

    internal fun publish(surface: PreviewSurfaceView) {
        runtime?.takeIf { it.hasActiveReactInstance() }
            ?.emitDeviceEvent("appstentPreviewSnapshot", surface.message())
    }
}

internal class PreviewBridgeModule(
    context: ReactApplicationContext,
    private val bridge: PreviewBridgePackage,
) : ReactContextBaseJavaModule(context) {
    override fun getName() = "AppstentPreviewBridge"

    @ReactMethod fun addListener(name: String) {}
    @ReactMethod fun removeListeners(count: Double) {}

    @ReactMethod fun getSnapshot(id: String, promise: Promise) {
        runOnUiThread { promise.resolve(bridge.surfaces[id]?.message()) }
    }

    @ReactMethod fun emitEvent(event: ReadableMap) {
        runOnUiThread {
            val fields = event.toHashMap()
            bridge.surfaces[fields["surfaceId"] as? String]?.receive(fields)
        }
    }

    @ReactMethod
    fun resolveDocument(id: String, revision: String, requestId: Double, identifier: String, kind: String, promise: Promise) {
        runOnUiThread {
            val surface = bridge.surfaces[id]
            if (surface == null) promise.resolve(null)
            else surface.resolve(revision, requestId, identifier, kind, promise)
        }
    }

    @ReactMethod fun cancelDocument(id: String, revision: String, requestId: Double) {
        runOnUiThread { bridge.surfaces[id]?.cancel(revision, requestId) }
    }
}

data class PreviewDocumentRequest(val surfaceId: String, val revision: String, val requestId: Double,
                                  val identifier: String, val kind: String)

class PreviewSurfaceView(
    context: Context,
    private val bridge: PreviewBridgePackage,
    val surfaceId: String,
    private val content: View,
    private val resolver: (PreviewDocumentRequest, (JSONObject?) -> Unit) -> Unit,
    private val onEvent: (Map<String, Any?>) -> Unit,
) : FrameLayout(context), AutoCloseable {
    private data class Pending(val revision: String, val identifier: String, val promise: Promise)
    private data class MediaFrame(
        val view: View,
        val target: View,
        val bounds: Rect,
        val bitmap: Bitmap,
        val ready: () -> Boolean,
    )
    private val pending = mutableMapOf<Double, Pending>()
    private var sequence = 0
    private var json: String? = null
    private var revision: String? = null
    private var livePreview = false
    private var selectedPath: String? = null
    private val invalidations = mutableMapOf<String, Int>()
    private var motionReplay = 0
    private var laidOut = false
    private var reported = false
    private var scheduled = false
    private var epoch = 0
    private val media = linkedMapOf<View, () -> Boolean>()
    private var mediaGeneration = 0
    private val main = Handler(Looper.getMainLooper())

    init {
        check(surfaceId !in bridge.surfaces)
        bridge.surfaces[surfaceId] = this
        addView(content, LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.MATCH_PARENT))
    }

    fun setSnapshot(snapshot: JSONObject?) {
        val next = snapshot?.getString("revision")
        require(next == null || (next.isNotBlank() && next != revision))
        if (bridge.surfaces[surfaceId] !== this) return
        cancelRequests()
        json = snapshot?.toString()
        media.clear()
        mediaGeneration++
        revision = next
        livePreview = snapshot?.optString("interactionMode") == "livePreview"
        selectedPath = null
        invalidations.clear()
        motionReplay = 0
        sequence++
        laidOut = false
        reported = false
        invalidateFrame()
        bridge.publish(this)
    }

    private fun acceptsControl(revision: String) =
        isOnUiThread() && bridge.surfaces[surfaceId] === this && this.revision == revision

    fun setSelectedPath(path: String?, revision: String): Boolean {
        if (!acceptsControl(revision) || !livePreview || path?.isEmpty() == true) return false
        selectedPath = path
        publishControls()
        return true
    }

    fun invalidateDocument(identifier: String, revision: String): Boolean {
        if (!acceptsControl(revision) || identifier.isBlank()) return false
        invalidations[identifier] = invalidations.getOrDefault(identifier, 0) + 1
        publishControls()
        pending.filterValues { it.identifier == identifier }.keys.forEach { cancel(revision, it) }
        return true
    }

    fun replayMotion(revision: String): Boolean {
        if (!acceptsControl(revision) || !livePreview) return false
        motionReplay++
        publishControls()
        return true
    }

    private fun publishControls() {
        sequence++
        bridge.publish(this)
    }

    internal fun message() = Arguments.createMap().apply {
        putString("surfaceId", surfaceId)
        putInt("sequence", sequence)
        putString("json", json)
        putMap("controls", Arguments.createMap().apply {
            putString("selectedPath", selectedPath)
            putInt("motionReplay", motionReplay)
            putMap("invalidations", Arguments.createMap().apply {
                invalidations.forEach { (identifier, version) -> putInt(identifier, version) }
            })
        })
    }

    internal fun receive(event: Map<String, Any?>) {
        val type = event["type"]
        if (type == "runtimeReady") {
            onEvent(event)
            return
        }
        if (revision == null || revision != event["revision"]) return
        if (type == "layoutReady") {
            laidOut = true
            scheduleFrame()
        }
        onEvent(event)
    }

    internal fun resolve(rev: String, id: Double, identifier: String, kind: String, promise: Promise) {
        if (rev != revision || id in pending) { promise.resolve(null); return }
        val work = Pending(rev, identifier, promise)
        pending[id] = work
        resolver(PreviewDocumentRequest(surfaceId, rev, id, identifier, kind)) { value ->
            runOnUiThread {
                if (pending[id] === work) {
                    pending.remove(id)
                    promise.resolve(value?.toString())
                }
            }
        }
    }

    internal fun cancel(rev: String, id: Double) {
        if (pending[id]?.revision == rev) pending.remove(id)?.promise?.resolve(null)
    }

    private fun cancelRequests() {
        val requests = pending.values.toList()
        pending.clear()
        requests.forEach { it.promise.resolve(null) }
    }

    override fun onAttachedToWindow() { super.onAttachedToWindow(); scheduleFrame() }
    override fun onDetachedFromWindow() {
        reported = false
        invalidateFrame()
        super.onDetachedFromWindow()
    }
    override fun onWindowVisibilityChanged(visibility: Int) {
        super.onWindowVisibilityChanged(visibility)
        if (visibility == View.VISIBLE) scheduleFrame()
    }
    override fun onLayout(changed: Boolean, left: Int, top: Int, right: Int, bottom: Int) {
        super.onLayout(changed, left, top, right, bottom)
        scheduleFrame()
    }

    private fun invalidateFrame() { epoch++; scheduled = false }

    private fun hasAttachedLayout() = laidOut && isAttachedToWindow && content.isAttachedToWindow &&
        isShown && content.isShown && windowVisibility == View.VISIBLE && content.width > 0 && content.height > 0

    private fun scheduleFrame() {
        if (scheduled || reported || !hasAttachedLayout()) return
        val generation = epoch
        scheduled = true
        // Wait across a traversal before accepting the matching attached layout.
        postOnAnimation {
            if (generation != epoch) return@postOnAnimation
            postOnAnimation nextFrame@{
                if (generation != epoch) return@nextFrame
                scheduled = false
                if (!hasAttachedLayout()) return@nextFrame
                reported = true
                onEvent(mapOf("type" to "frameReady", "surfaceId" to surfaceId, "revision" to revision))
            }
        }
    }

    /**
     * The producer reports ready only after it presents a frame for this revision.
     * Call again if the producer changes within the revision.
     */
    fun registerMediaView(view: View, revision: String, isFrameCurrent: () -> Boolean): Boolean {
        if (!isOnUiThread() || this.revision != revision || !ownsMediaView(view) ||
            (view !is SurfaceView && !textureSlot(view))) return false
        media[view] = isFrameCurrent
        mediaGeneration++
        return true
    }

    private fun textureSlot(view: View): Boolean {
        val parent = view.parent as? FrameLayout ?: return false
        return view is TextureView && parent !== this && parent.childCount == 1
    }

    private fun mediaTarget(view: View): View? = when {
        view is SurfaceView -> view
        textureSlot(view) -> (view.parent as FrameLayout).takeIf { slot ->
            view.left == 0 && view.top == 0 && view.width == slot.width &&
                view.height == slot.height && view.matrix.isIdentity
        }
        else -> null
    }

    private fun ownsMediaView(view: View): Boolean {
        var ancestor = view.parent
        while (ancestor is View) {
            if (ancestor === this) return true
            ancestor = ancestor.parent
        }
        return false
    }

    // The React subtree is remounted for each revision. Host-owned media registers explicitly.
    private fun mediaInContent(view: View): List<View> = when {
        !view.isShown -> emptyList()
        view is SurfaceView || view is TextureView -> listOf(view)
        view is ViewGroup -> (0 until view.childCount).flatMap { mediaInContent(view.getChildAt(it)) }
        else -> emptyList()
    }

    private fun captureBounds(revision: String): Rect? {
        if (!isOnUiThread() || !reported || this.revision != revision || !hasAttachedLayout()) return null
        return Rect().takeIf { getLocalVisibleRect(it) && it.intersect(0, 0, width, height) }
    }

    /** Main-thread capture for surfaces without separately composited media. */
    fun capture(revision: String): Bitmap? {
        val crop = captureBounds(revision) ?: return null
        if (media.isNotEmpty() || mediaInContent(content).isNotEmpty()) return null
        val generation = epoch
        val bitmap = drawCapture(crop) ?: return null
        if (generation == epoch && captureBounds(revision) == crop) return bitmap
        bitmap.recycle()
        return null
    }

    /** Main-thread request. Completion runs on main, with null if the capture was invalidated. */
    fun capture(revision: String, completion: (Bitmap?) -> Unit) {
        check(isOnUiThread())
        val crop = captureBounds(revision)
        if (crop == null) { completion(null); return }
        val generation = epoch
        val registration = mediaGeneration
        val frames = mutableListOf<MediaFrame>()
        val automaticMedia = mediaInContent(content)
        val sources = media.toMutableMap()
        for (view in automaticMedia) sources.putIfAbsent(view) { true }
        val visibleMedia = sources.toList().filter { (view, _) ->
            !ownsMediaView(view) || (view.isShown && view.getGlobalVisibleRect(Rect()))
        }

        fun current() = generation == epoch && registration == mediaGeneration && captureBounds(revision) == crop

        fun finish(valid: Boolean) {
            val mediaCurrent = valid && current() && mediaInContent(content) == automaticMedia &&
                frames.all { (view, target, bounds, bitmap, ready) ->
                    ownsMediaView(view) && view.isAttachedToWindow && view.isShown && mediaTarget(view) === target &&
                        view.width == bitmap.width && view.height == bitmap.height &&
                        Rect().let { view.getGlobalVisibleRect(it) && bounds == it } && ready()
                }
            val overlays = if (mediaCurrent && current()) frames.map { (_, target, _, bitmap) ->
                val original = target.foreground
                val gravity = target.foregroundGravity
                val drawable = BitmapDrawable(resources, bitmap).apply { this.gravity = Gravity.FILL }
                target.foregroundGravity = Gravity.FILL
                target.foreground = if (original == null) drawable else LayerDrawable(arrayOf(drawable, original))
                Triple(target, original, gravity)
            } else null
            val image = if (overlays == null) null else try {
                drawCapture(crop)
            } finally {
                overlays.forEach { (view, original, gravity) ->
                    view.foreground = original
                    view.foregroundGravity = gravity
                }
            }
            frames.forEach { it.bitmap.recycle() }
            if (image != null && !current()) {
                image.recycle()
                completion(null)
            } else completion(image)
        }

        fun collect(index: Int) {
            if (!current()) { finish(false); return }
            if (index == visibleMedia.size) { finish(true); return }
            val (view, ready) = visibleMedia[index]
            if (!ownsMediaView(view) || !view.isAttachedToWindow || !ready() || !current()) {
                finish(false)
                return
            }
            val target = mediaTarget(view)
            val bounds = Rect()
            val width = view.width
            val height = view.height
            if (target == null || !view.getGlobalVisibleRect(bounds) || width <= 0 || height <= 0) {
                finish(false)
                return
            }
            fun collected(bitmap: Bitmap?) {
                if (bitmap == null || !current() || !ownsMediaView(view) || !view.isShown ||
                    !view.isAttachedToWindow || !ready() || !current()) {
                    bitmap?.recycle()
                    finish(false)
                    return
                }
                frames.add(MediaFrame(view, target, bounds, bitmap, ready))
                collect(index + 1)
            }
            when (view) {
                is TextureView -> collected(view.bitmap)
                is SurfaceView -> {
                    val surface = view.holder.surface
                    if (!surface.isValid) { finish(false); return }
                    val buffer = Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888)
                    try {
                        PixelCopy.request(view, buffer, { result ->
                            if (result == PixelCopy.SUCCESS && surface.isValid) {
                                collected(buffer)
                            } else {
                                buffer.recycle()
                                collected(null)
                            }
                        }, main)
                    } catch (_: IllegalArgumentException) {
                        buffer.recycle()
                        collected(null)
                    }
                }
            }
        }
        collect(0)
    }

    private fun drawCapture(crop: Rect): Bitmap? {
        val bitmap = Bitmap.createBitmap(crop.width(), crop.height(), Bitmap.Config.ARGB_8888)
        return try {
            val canvas = Canvas(bitmap)
            canvas.translate(-crop.left.toFloat(), -crop.top.toFloat())
            draw(canvas)
            bitmap
        } catch (_: IllegalArgumentException) {
            bitmap.recycle()
            null
        }
    }

    override fun close() {
        if (bridge.surfaces[surfaceId] !== this) return
        bridge.surfaces.remove(surfaceId)
        cancelRequests()
        laidOut = false
        media.clear()
        mediaGeneration++
        invalidateFrame()
    }
}
