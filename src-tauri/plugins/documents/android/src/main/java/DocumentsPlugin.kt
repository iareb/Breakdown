package io.github.iareb.breakdown.documents

import android.app.Activity
import android.content.ClipData
import android.content.Intent
import android.net.Uri
import android.provider.DocumentsContract
import android.provider.DocumentsContract.Document
import android.provider.OpenableColumns
import android.util.Base64
import androidx.core.content.FileProvider
import androidx.activity.result.ActivityResult
import app.tauri.annotation.ActivityCallback
import app.tauri.annotation.Command
import app.tauri.annotation.InvokeArg
import app.tauri.annotation.TauriPlugin
import app.tauri.plugin.Invoke
import app.tauri.plugin.JSArray
import app.tauri.plugin.JSObject
import app.tauri.plugin.Plugin

@InvokeArg
class PickArgs {
    /** "open" for ACTION_OPEN_DOCUMENT, "get" for ACTION_GET_CONTENT (what the dialog plugin uses). */
    var action: String? = null
    var multiple: Boolean = false
    /** The kinds of file the picker offers, e.g. the DOCX type; everything when empty. */
    var mime: Array<String>? = null
}

@InvokeArg
class UriArgs {
    lateinit var uri: String
}

@InvokeArg
class FileArgs {
    /** The name offered to the reader, e.g. "Chapter 3_storyboard.pdf". */
    lateinit var name: String
    var mime: String = "application/pdf"
    /** The file's bytes, in base64: plugin arguments travel as JSON. */
    lateinit var data: String
}

private fun ms(since: Long) = (System.nanoTime() - since) / 1_000_000.0

private fun failure(e: Throwable) = e.javaClass.simpleName + ": " + (e.message ?: "")

@TauriPlugin
class DocumentsPlugin(private val activity: Activity) : Plugin(activity) {
    private val resolver get() = activity.contentResolver

    @Command
    fun pickFiles(invoke: Invoke) {
        val args = invoke.parseArgs(PickArgs::class.java)
        val intent = Intent(if (args.action == "get") Intent.ACTION_GET_CONTENT else Intent.ACTION_OPEN_DOCUMENT)
        intent.addCategory(Intent.CATEGORY_OPENABLE)
        intent.type = "*/*"
        args.mime?.takeIf { it.isNotEmpty() }?.let { intent.putExtra(Intent.EXTRA_MIME_TYPES, it) }
        intent.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, args.multiple)
        startActivityForResult(invoke, intent, "filesPicked")
    }

    @ActivityCallback
    fun filesPicked(invoke: Invoke, result: ActivityResult) {
        val data = result.data
        if (result.resultCode != Activity.RESULT_OK || data == null) {
            invoke.reject("cancelled")
            return
        }
        val uris = mutableListOf<Uri>()
        val clip = data.clipData
        if (clip != null) {
            for (i in 0 until clip.itemCount) uris.add(clip.getItemAt(i).uri)
        } else {
            data.data?.let { uris.add(it) }
        }
        val files = JSArray()
        for (uri in uris) {
            val file = describeUri(uri)
            file.put("persistable", data.flags and Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION != 0)
            file.put("persisted", persist(uri))
            files.put(file)
        }
        val res = JSObject()
        res.put("files", files)
        invoke.resolve(res)
    }

    @Command
    fun pickFolder(invoke: Invoke) {
        startActivityForResult(invoke, Intent(Intent.ACTION_OPEN_DOCUMENT_TREE), "folderPicked")
    }

    @ActivityCallback
    fun folderPicked(invoke: Invoke, result: ActivityResult) {
        val tree = result.data?.data
        if (result.resultCode != Activity.RESULT_OK || tree == null) {
            invoke.reject("cancelled")
            return
        }
        val res = describeUri(DocumentsContract.buildDocumentUriUsingTree(tree, DocumentsContract.getTreeDocumentId(tree)))
        res.put("uri", tree.toString())
        res.put("persisted", persist(tree))
        invoke.resolve(res)
    }

    @Command
    fun listFolder(invoke: Invoke) {
        val tree = Uri.parse(invoke.parseArgs(UriArgs::class.java).uri)
        val started = System.nanoTime()
        val files = JSArray()
        var folders = 0
        try {
            val pending = ArrayDeque<Pair<String, String>>()
            pending.addLast(DocumentsContract.getTreeDocumentId(tree) to "")
            val columns = arrayOf(
                Document.COLUMN_DOCUMENT_ID, Document.COLUMN_DISPLAY_NAME, Document.COLUMN_MIME_TYPE,
                Document.COLUMN_SIZE, Document.COLUMN_LAST_MODIFIED
            )
            while (pending.isNotEmpty()) {
                val (id, path) = pending.removeFirst()
                val children = DocumentsContract.buildChildDocumentsUriUsingTree(tree, id)
                resolver.query(children, columns, null, null, null)?.use { c ->
                    while (c.moveToNext()) {
                        val childId = c.getString(0)
                        val name = c.getString(1)
                        if (c.getString(2) == Document.MIME_TYPE_DIR) {
                            folders++
                            pending.addLast(childId to "$path$name/")
                        } else {
                            val file = JSObject()
                            file.put("uri", DocumentsContract.buildDocumentUriUsingTree(tree, childId).toString())
                            file.put("path", path + name)
                            file.put("mime", c.getString(2))
                            file.put("size", c.getLong(3))
                            file.put("modified", c.getLong(4))
                            files.put(file)
                        }
                    }
                }
            }
        } catch (e: Exception) {
            invoke.reject(failure(e))
            return
        }
        val res = JSObject()
        res.put("files", files)
        res.put("folders", folders)
        res.put("ms", (System.nanoTime() - started) / 1_000_000)
        invoke.resolve(res)
    }

    /**
     * The files directly in a folder (not in its subfolders), with their names and sizes,
     * and whether the address is a folder at all: a kept folder, or one inside it.
     */
    @Command
    fun children(invoke: Invoke) {
        val uri = Uri.parse(invoke.parseArgs(UriArgs::class.java).uri)
        val res = JSObject()
        val files = JSArray()
        try {
            val id = if (DocumentsContract.isDocumentUri(activity, uri)) {
                DocumentsContract.getDocumentId(uri)
            } else {
                DocumentsContract.getTreeDocumentId(uri)
            }
            val self = DocumentsContract.buildDocumentUriUsingTree(uri, id)
            val mime = resolver.query(self, arrayOf(Document.COLUMN_MIME_TYPE), null, null, null)?.use { c ->
                if (c.moveToFirst()) c.getString(0) else null
            }
            if (mime != Document.MIME_TYPE_DIR) {
                res.put("folder", false)
                res.put("files", files)
                invoke.resolve(res)
                return
            }
            val columns = arrayOf(Document.COLUMN_DOCUMENT_ID, Document.COLUMN_DISPLAY_NAME, Document.COLUMN_MIME_TYPE, Document.COLUMN_SIZE)
            resolver.query(DocumentsContract.buildChildDocumentsUriUsingTree(uri, id), columns, null, null, null)?.use { c ->
                while (c.moveToNext()) {
                    if (c.getString(2) == Document.MIME_TYPE_DIR) continue
                    val file = JSObject()
                    file.put("name", c.getString(1))
                    file.put("uri", DocumentsContract.buildDocumentUriUsingTree(uri, c.getString(0)).toString())
                    file.put("size", if (c.isNull(3)) 0L else c.getLong(3))
                    files.put(file)
                }
            }
        } catch (e: Exception) {
            invoke.reject(failure(e))
            return
        }
        res.put("folder", true)
        res.put("files", files)
        invoke.resolve(res)
    }

    @Command
    fun describe(invoke: Invoke) {
        invoke.resolve(describeUri(Uri.parse(invoke.parseArgs(UriArgs::class.java).uri)))
    }

    /**
     * Size and last change of a file, as its provider reports them, and how long asking took.
     * Breakdown follows a script by asking this every second.
     */
    @Command
    fun stat(invoke: Invoke) {
        val uri = Uri.parse(invoke.parseArgs(UriArgs::class.java).uri)
        val started = System.nanoTime()
        val res = JSObject()
        try {
            val columns = arrayOf(Document.COLUMN_SIZE, Document.COLUMN_LAST_MODIFIED)
            val found = resolver.query(uri, columns, null, null, null)?.use { c ->
                if (c.moveToFirst()) {
                    res.put("size", if (c.isNull(0)) -1L else c.getLong(0))
                    res.put("modified", if (c.isNull(1)) -1L else c.getLong(1))
                    true
                } else {
                    false
                }
            } ?: false
            if (!found) res.put("error", "no row")
        } catch (e: Exception) {
            res.put("error", failure(e))
        }
        res.put("us", (System.nanoTime() - started) / 1_000)
        invoke.resolve(res)
    }

    /** Reads the whole file: its length, a 64-bit FNV-1a fingerprint and how long it took. */
    @Command
    fun read(invoke: Invoke) {
        val uri = Uri.parse(invoke.parseArgs(UriArgs::class.java).uri)
        val started = System.nanoTime()
        val res = JSObject()
        try {
            val bytes = resolver.openInputStream(uri)?.use { it.readBytes() } ?: throw Exception("no stream")
            var hash = -0x340d631b7bdddcdbL // 0xcbf29ce484222325
            for (b in bytes) {
                hash = hash xor (b.toLong() and 0xff)
                hash *= 0x100000001b3L
            }
            res.put("bytes", bytes.size)
            res.put("fingerprint", java.lang.Long.toUnsignedString(hash, 16).padStart(16, '0'))
        } catch (e: Exception) {
            res.put("error", failure(e))
        }
        res.put("ms", (System.nanoTime() - started) / 1_000_000.0)
        invoke.resolve(res)
    }

    /** "Save to…": the system asks where (the phone, Google Drive, …) and under what name. */
    @Command
    fun saveAs(invoke: Invoke) {
        val args = invoke.parseArgs(FileArgs::class.java)
        val intent = Intent(Intent.ACTION_CREATE_DOCUMENT)
        intent.addCategory(Intent.CATEGORY_OPENABLE)
        intent.type = args.mime
        intent.putExtra(Intent.EXTRA_TITLE, args.name)
        startActivityForResult(invoke, intent, "savePlaceChosen")
    }

    @ActivityCallback
    fun savePlaceChosen(invoke: Invoke, result: ActivityResult) {
        val uri = result.data?.data
        if (result.resultCode != Activity.RESULT_OK || uri == null) {
            invoke.reject("cancelled")
            return
        }
        val res = JSObject()
        try {
            val t0 = System.nanoTime()
            val bytes = Base64.decode(invoke.parseArgs(FileArgs::class.java).data, Base64.DEFAULT)
            res.put("decodeMs", ms(t0))
            val t1 = System.nanoTime()
            // "wt" truncates a file that was already there; not every provider knows it
            val out = try { resolver.openOutputStream(uri, "wt") } catch (e: Exception) { resolver.openOutputStream(uri, "w") }
            out?.use { it.write(bytes) } ?: throw Exception("no stream")
            res.put("writeMs", ms(t1))
            res.put("bytes", bytes.size)
        } catch (e: Exception) {
            res.put("error", failure(e))
        }
        val about = describeUri(uri)
        res.put("uri", uri.toString())
        res.put("name", about.optString("name"))
        res.put("sizeAfter", about.optLong("size", -1))
        invoke.resolve(res)
    }

    private var shareStarted = 0L

    /** "Share": the file goes to the app cache and the system's share sheet offers it to other apps. */
    @Command
    fun share(invoke: Invoke) {
        val args = invoke.parseArgs(FileArgs::class.java)
        try {
            shareStarted = System.nanoTime()
            val bytes = Base64.decode(args.data, Base64.DEFAULT)
            val dir = java.io.File(activity.cacheDir, "share")
            dir.mkdirs()
            dir.listFiles()?.forEach { it.delete() } // only the last shared file is kept
            val file = java.io.File(dir, args.name)
            file.writeBytes(bytes)
            val uri = FileProvider.getUriForFile(activity, activity.packageName + ".fileprovider", file)
            val send = Intent(Intent.ACTION_SEND)
            send.type = args.mime
            send.putExtra(Intent.EXTRA_STREAM, uri)
            send.clipData = ClipData.newRawUri(args.name, uri)
            send.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
            startActivityForResult(invoke, Intent.createChooser(send, null), "shareClosed")
        } catch (e: Exception) {
            invoke.reject(failure(e))
        }
    }

    @ActivityCallback
    fun shareClosed(invoke: Invoke, result: ActivityResult) {
        val res = JSObject()
        // the share sheet's result says little: most apps answer "cancelled" even after sending
        res.put("resultCode", result.resultCode)
        res.put("secondsOpen", ms(shareStarted) / 1000.0)
        invoke.resolve(res)
    }

    @Command
    fun held(invoke: Invoke) {
        val list = JSArray()
        for (p in resolver.persistedUriPermissions) {
            val item = JSObject()
            item.put("uri", p.uri.toString())
            item.put("read", p.isReadPermission)
            item.put("time", p.persistedTime)
            list.put(item)
        }
        val res = JSObject()
        res.put("held", list)
        invoke.resolve(res)
    }

    @Command
    fun release(invoke: Invoke) {
        val uri = Uri.parse(invoke.parseArgs(UriArgs::class.java).uri)
        val res = JSObject()
        try {
            resolver.releasePersistableUriPermission(uri, Intent.FLAG_GRANT_READ_URI_PERMISSION)
            res.put("released", true)
        } catch (e: Exception) {
            res.put("released", false)
            res.put("error", failure(e))
        }
        invoke.resolve(res)
    }

    private fun persist(uri: Uri): String = try {
        resolver.takePersistableUriPermission(uri, Intent.FLAG_GRANT_READ_URI_PERMISSION)
        "yes"
    } catch (e: Exception) {
        failure(e)
    }

    /** The file's name and size as the system gives them, and whether it opens now. */
    private fun describeUri(uri: Uri): JSObject {
        val res = JSObject()
        res.put("uri", uri.toString())
        try {
            resolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE), null, null, null)?.use { c ->
                if (c.moveToFirst()) {
                    res.put("name", c.getString(0))
                    if (!c.isNull(1)) res.put("size", c.getLong(1))
                }
            }
        } catch (e: Exception) {
            res.put("queryError", failure(e))
        }
        try {
            resolver.openFileDescriptor(uri, "r")?.use { res.put("readable", true) }
        } catch (e: Exception) {
            res.put("readable", false)
            res.put("openError", failure(e))
        }
        return res
    }
}
