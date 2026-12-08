pipeline {
    agent any

    stages {
        stage('Check Docker') {
            steps {
                bat 'docker version'
            }
        }

        stage('Build Docker Image') {
            steps {
                bat 'docker build -t madhu58/graphene-limitations-explorer:latest .'
            }
        }

        stage('Docker Login') {
            steps {
                withCredentials([usernamePassword(credentialsId: 'docker-creds', usernameVariable: 'USER', passwordVariable: 'PASS')]) {
                    bat 'echo %PASS% | docker login -u %USER% --password-stdin'
                }
            }
        }

        stage('Push Image') {
            steps {
                bat 'docker push madhu58/graphene-limitations-explorer:latest'
            }
        }

        stage('Run Container') {
            steps {
                bat 'docker rm -f graphene-container || echo no container'
                bat 'docker run -d -p 5001:80 --name graphene-container madhu58/graphene-limitations-explorer:latest'
            }
        }
    }

    post {
        always {
            echo 'Pipeline finished'
        }
        success {
            echo 'Pipeline success'
        }
        failure {
            echo 'Pipeline failed'
        }
    }
}pipeline {
    agent any

    stages {
        stage('Check Docker') {
            steps {
                bat 'docker version'
            }
        }

        stage('Build Docker Image') {
            steps {
                bat 'docker build -t madhu58/graphene-limitations-explorer:latest .'
            }
        }

        stage('Docker Login') {
            steps {
                withCredentials([usernamePassword(credentialsId: 'docker-creds', usernameVariable: 'USER', passwordVariable: 'PASS')]) {
                    bat 'echo %PASS% | docker login -u %USER% --password-stdin'
                }
            }
        }

        stage('Push Image') {
            steps {
                bat 'docker push madhu58/graphene-limitations-explorer:latest'
            }
        }

        stage('Run Container') {
            steps {
                bat 'docker rm -f graphene-container || echo no container'
                bat 'docker run -d -p 5001:80 --name graphene-container madhu58/graphene-limitations-explorer:latest'
            }
        }
    }

    post {
        always {
            echo 'Pipeline finished'
        }
        success {
            echo 'Pipeline success'
        }
        failure {
            echo 'Pipeline failed'
        }
    }
}
