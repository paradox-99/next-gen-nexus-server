const express = require("express");
const cors = require("cors");
const { MongoClient, ServerApiVersion, ObjectId } = require("mongodb");
require("dotenv").config();
const app = express();
const port = process.env.PORT || 3000;

app.use(cors());
app.use(express.json());

const uri = `mongodb+srv://${process.env.db_name}:${process.env.db_password}@cluster0.qp0botc.mongodb.net/?retryWrites=true&w=majority&appName=Cluster0`;

// Create a MongoClient with a MongoClientOptions object to set the Stable API version
const client = new MongoClient(uri, {
    serverApi: {
        version: ServerApiVersion.v1,
        strict: true,
        deprecationErrors: true,
    },
});

async function run() {
    try {
        const productsCollection = client.db("nextGenNexus").collection("products");
        const usersCollection = client.db("nextGenNexus").collection("users");

        app.get("/products", async (req, res) => {
            const query = {};
            const cursor = spotsCollection.find(query);
            const products = await cursor.toArray();
            res.send(products);
        });

        app.post("/createUsers", async(req, res) => {
            const user = req.body;
            const query = { uid: user.uid };
            const userExists = await usersCollection.findOne(query);

            if(userExists)
                    return res.send({ message: 'user already exists', insertedId: null })

            const result = await usersCollection.insertOne(user);
            res.send(result);
        })

    } finally {

    }
}
run().catch(console.dir);

app.get("/", (req, res) => {
    res.send("Welcome to NextGenNexus. You are in server side.");
});

app.listen(port, () => {
    console.log(`Running in port no: ${port}`);
});
