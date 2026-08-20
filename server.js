require("dotenv").config()

const express = require("express");
const http = require("http");
const { Server } = require("socket.io");
const cors = require("cors");
const mongoose = require("mongoose");
const bcrypt = require("bcryptjs")
const jwt = require("jsonwebtoken")

const app = express();

app.use(cors());
app.use(express.json())

const server = http.createServer(app);
const io = new Server(server, { cors: { origin: "*" } });

mongoose
  .connect(process.env.MONGODB_URI)
  .then(() => [console.log("Terhubung ke MongoDB")])
  .catch((err) => {
    console.error("❌ Gagal konek MongoDB:", err.message);
  });

const userSchema = new mongoose.Schema({
  username: {
    type: String,
    required: true,
    unique: true
  },
  password: {
    type: String,
    required: true,
    unique: true
  }
})
const User = mongoose.model("User", userSchema)

const messageSchema = new mongoose.Schema({
  text: String,
  sender: String,
  room: String,
  createdAt: { type: Date, default: Date.now },
});
const Message = mongoose.model("Message", messageSchema);

app.post("/register", async (req, res) => {
  try{
    const {username, password} = req.body

    if(!username || !password){
      return res.status(400).json({message:"Username dan password wajib diisi" });
    }

    const existingUser = await User.findOne({username})
    if (existingUser) {
      return res.status(400).json({ message: "Username sudah dipakai" });
    }

    const existingPassword = await User.findOne({password})
    if (existingPassword) {
      return res.status(400).json({ message: "Password sudah dipakai" });
    }

    const hashedPassword = await bcrypt.hash(password, 10);
 
    const newUser = new User({ username, password: hashedPassword });
    await newUser.save();
 
    res.status(201).json({ message: "Registrasi berhasil" });
  } catch (err) {
    console.error("Error register:", err.message);
    res.status(500).json({ message: "Terjadi kesalahan server" });
  }
})

app.post("/login", async (req, res) => {
  try {
    const { username, password } = req.body;
 
    if (!username || !password) {
      return res.status(400).json({ message: "Username dan password wajib diisi" });
    }
 
    const user = await User.findOne({ username });
    if (!user) {
      return res.status(400).json({ message: "Username atau password salah" });
    }
 
    // bandingkan password yang diketik dengan hash yang tersimpan
    const isMatch = await bcrypt.compare(password, user.password);
    if (!isMatch) {
      return res.status(400).json({ message: "Username atau password salah" });
    }
 
    // buat token JWT, isinya username & id user, berlaku 7 hari
    const token = jwt.sign(
      { id: user._id, username: user.username },
      process.env.JWT_SECRET,
      { expiresIn: "7d" }
    );
 
    res.json({ token, username: user.username });
  } catch (err) {
    console.error("Error login:", err.message);
    res.status(500).json({ message: "Terjadi kesalahan server" });
  }
});


io.on("connection", (socket) => {
  console.log("User connected:", socket.id);

  socket.on("join_room", async (roomName) => {
    socket.join(roomName);
    console.log(`Socket ${socket.id} joined room: ${roomName}`);

    socket.to(roomName).emit("system_message", () => {
      text: "Seseorang baru saja bergabung ke room ini.";
    });

    try {
      const history = await Message.find({ room: roomName })
        .sort({ createdAt: 1 })
        .limit(50);

      socket.emit("chat_history", history);
    } catch (err) {
      console.error("Gagal ambil history:", err.message);
    }
  });

  socket.on("send_message", async (data) => {
    try {
      const newMessage = new Message({
        text: data.text,
        sender: data.sender,
        room: data.room,
      });

      await newMessage.save();
    } catch (err) {
      console.error("Gagal simpan pesan:", err.message);
    }

    io.to(data.room).emit("receive_message", data);
  });


  socket.on("disconnect", () => {
    console.log("User disconnected:", socket.id);
  });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
});
