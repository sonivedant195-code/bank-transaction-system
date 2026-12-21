const mongoose = require("mongoose")
function connectDB(){
    mongoose.connect(process.env.MONGO_URI)
      .then(() =>{
        console.log("DB connected")
     })
       .catch(err => {
        console.log("error in db"+err.message)
        process.exit(1)
        
       })
}

module.exports = connectDB;